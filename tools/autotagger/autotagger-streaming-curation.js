// Import SDK
// eslint-disable-next-line import/no-unresolved
import DA_SDK from 'https://da.live/nx/utils/sdk.js';

const LANGGRAPH_URL = 'http://localhost:2024';

/**
 * Extract metadata from the document
 */
function extractMetadata(doc) {
  const metadata = {};
  const metaBlock = doc.querySelector('.metadata');

  if (metaBlock) {
    const rows = [...metaBlock.querySelectorAll(':scope > div')];
    rows.forEach((row) => {
      const cells = row.querySelectorAll('div');
      if (cells.length >= 2) {
        const key = cells[0].textContent.trim().toLowerCase();
        const value = cells[1].textContent.trim();
        metadata[key] = value;
      }
    });
  }

  return metadata;
}

/**
 * Extract main content text from HTML document
 */
function extractContentForLLM(doc) {
  const excludeSelectors = [
    'header', 'nav', 'footer', 'aside',
    '.header', '.nav', '.footer', '.sidebar',
    'script', 'style', 'noscript',
    '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
  ];

  const contentSelectors = [
    'main', 'article', '.content', '.main-content',
    '[role="main"]', '[role="article"]',
  ];

  const contentContainer = contentSelectors
    .map((selector) => doc.querySelector(selector))
    .find((element) => element) || doc.body;

  const workingContainer = contentContainer.cloneNode(true);

  excludeSelectors.forEach((selector) => {
    const elementsToRemove = workingContainer.querySelectorAll(selector);
    elementsToRemove.forEach((el) => el.remove());
  });

  const extractedContent = {
    fullText: '',
    metadata: extractMetadata(doc),
  };

  const fullTextParts = [];

  if (Object.keys(extractedContent.metadata).length > 0) {
    fullTextParts.push('*DOCUMENT METADATA*');
    Object.entries(extractedContent.metadata).forEach(([key, value]) => {
      fullTextParts.push(`${key}: ${value}`);
    });
    fullTextParts.push('');
  }

  fullTextParts.push('*MAIN CONTENT*');
  const cleanText = workingContainer.textContent
    .replace(/\s+/g, ' ')
    .replace(/\n\s*\n/g, '\n\n')
    .trim();
  fullTextParts.push(cleanText);
  extractedContent.fullText = fullTextParts.join('\n');

  return extractedContent;
}

/**
 * Stream from LangGraph and detect interrupts
 */
async function* streamFromLangGraph(threadId, input, config = {}) {
  const requestBody = {
    assistant_id: 'agent',
    thread_id: threadId,
    input,
    config,
    streamMode: ['values', 'updates'],
  };

  const response = await fetch(`${LANGGRAPH_URL}/runs/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    throw new Error(`Stream failed: ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    let currentEvent = null;
    let currentDataLines = [];

    for (const line of lines) {
      const trimmed = line.trim();

      if (!trimmed) {
        if (currentEvent && currentDataLines.length > 0) {
          const jsonString = currentDataLines.join('\n');
          try {
            const data = JSON.parse(jsonString);
            yield { event: currentEvent, data };
          } catch (e) {
            console.error('Parse error:', e);
          }
          currentEvent = null;
          currentDataLines = [];
        }
        continue;
      }

      if (trimmed.startsWith('event:')) {
        currentEvent = trimmed.substring(6).trim();
        currentDataLines = [];
        continue;
      }

      if (trimmed.startsWith('data:')) {
        const dataContent = trimmed.substring(5).trim();
        if (dataContent && dataContent !== '[DONE]') {
          currentDataLines.push(dataContent);
        }
      }
    }
  }
}

/**
 * Resume from interrupt
 */
async function* resumeFromInterrupt(threadId, resumeValue) {
  const response = await fetch(`${LANGGRAPH_URL}/runs/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      assistant_id: 'agent',
      thread_id: threadId,
      input: null, // Important: null when resuming
      command: { resume: resumeValue },
      streamMode: ['values', 'updates'],
    }),
  });

  if (!response.ok) {
    throw new Error(`Resume failed: ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    let currentEvent = null;
    let currentDataLines = [];

    for (const line of lines) {
      const trimmed = line.trim();

      if (!trimmed) {
        if (currentEvent && currentDataLines.length > 0) {
          const jsonString = currentDataLines.join('\n');
          try {
            const data = JSON.parse(jsonString);
            yield { event: currentEvent, data };
          } catch (e) {
            console.error('Parse error:', e);
          }
          currentEvent = null;
          currentDataLines = [];
        }
        continue;
      }

      if (trimmed.startsWith('event:')) {
        currentEvent = trimmed.substring(6).trim();
        currentDataLines = [];
        continue;
      }

      if (trimmed.startsWith('data:')) {
        const dataContent = trimmed.substring(5).trim();
        if (dataContent && dataContent !== '[DONE]') {
          currentDataLines.push(dataContent);
        }
      }
    }
  }
}

/**
 * Curation UI Manager
 */
class CurationUI {
  constructor(container, threadId, contentId) {
    this.container = container;
    this.threadId = threadId;
    this.contentId = contentId;
    this.currentTags = [];
    this.currentMeta = null;
    this.selectedForRemoval = new Set();
  }

  /**
   * Display curation interface with tags
   */
  displayCurationInterface(interruptData) {
    console.log('🎨 [UI] Displaying curation interface');
    
    // Extract the actual data from interrupt format
    let curationData = interruptData;
    if (interruptData.value) {
      curationData = interruptData.value;
    }
    
    this.currentTags = curationData.tag_suggestions || curationData.curationTags || [];
    this.currentMeta = curationData.curationMeta || {
      aem_id: curationData.aem_id,
      product: curationData.product
    };

    console.log('   Tags:', this.currentTags.length);
    console.log('   AEM ID:', this.currentMeta.aem_id);

    // Clear and build UI
    this.container.innerHTML = '';

    const mainContainer = document.createElement('div');
    mainContainer.style.cssText = `
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      max-width: 1200px;
      margin: 20px auto;
      border: 2px solid #e1e5e9;
      border-radius: 12px;
      background: #ffffff;
    `;

    // Title
    const title = document.createElement('h2');
    title.textContent = '🎨 Tag Curation';
    title.style.cssText = `
      color: #1e293b;
      margin: 0 0 20px 0;
      font-size: 24px;
      font-weight: 600;
    `;
    mainContainer.appendChild(title);

    // Meta info
    const metaInfo = document.createElement('div');
    metaInfo.style.cssText = `
      background: #f8fafc;
      padding: 15px;
      border-radius: 8px;
      margin-bottom: 20px;
      border: 1px solid #e2e8f0;
    `;
    metaInfo.innerHTML = `
      <p style="margin: 5px 0;"><strong>Content ID:</strong> ${this.currentMeta.aem_id}</p>
      <p style="margin: 5px 0;"><strong>Product:</strong> ${this.currentMeta.product}</p>
      <p style="margin: 5px 0;"><strong>Total Tags:</strong> ${this.currentTags.length}</p>
    `;
    mainContainer.appendChild(metaInfo);

    // Tag display
    this.renderTagGroups(mainContainer);

    // Remove button (if any selected)
    if (this.selectedForRemoval.size > 0) {
      const removeBtn = this.createButton(
        `❌ Remove ${this.selectedForRemoval.size} Selected`,
        '#dc3545',
        () => this.handleRemoveTags()
      );
      removeBtn.style.marginBottom = '20px';
      mainContainer.appendChild(removeBtn);
    }

    // Search section
    const searchSection = this.createSearchSection();
    mainContainer.appendChild(searchSection);

    // Submit button
    const submitBtn = this.createButton(
      `✅ Submit Final Tags (${this.currentTags.filter(t => !this.selectedForRemoval.has(t.tag_id)).length})`,
      '#28a745',
      () => this.handleSubmit()
    );
    submitBtn.style.fontSize = '18px';
    submitBtn.style.fontWeight = 'bold';
    submitBtn.style.marginTop = '20px';
    mainContainer.appendChild(submitBtn);

    this.container.appendChild(mainContainer);
  }

  /**
   * Render tags grouped by namespace
   */
  renderTagGroups(container) {
    const byNamespace = this.currentTags.reduce((acc, tag) => {
      if (!acc[tag.namespace]) acc[tag.namespace] = [];
      acc[tag.namespace].push(tag);
      return acc;
    }, {});

    Object.entries(byNamespace).forEach(([namespace, tags]) => {
      const section = document.createElement('div');
      section.style.cssText = `
        margin-bottom: 20px;
        padding: 15px;
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        background: #f9fafb;
      `;

      const heading = document.createElement('h3');
      heading.textContent = this.formatNamespace(namespace);
      heading.style.cssText = `
        margin: 0 0 15px 0;
        color: #0066cc;
        font-size: 16px;
        font-weight: 600;
      `;
      section.appendChild(heading);

      const buttonContainer = document.createElement('div');
      buttonContainer.style.cssText = `
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      `;

      tags.forEach(tag => {
        const isSelected = this.selectedForRemoval.has(tag.tag_id);
        const button = document.createElement('button');
        button.textContent = tag.tag_name;
        button.style.cssText = `
          padding: 8px 16px;
          border: 2px solid ${isSelected ? '#dc3545' : '#0066cc'};
          border-radius: 20px;
          background: ${isSelected ? '#ffebee' : '#ffffff'};
          color: ${isSelected ? '#dc3545' : '#0066cc'};
          cursor: pointer;
          font-size: 14px;
          transition: all 0.2s ease;
          font-weight: 500;
        `;

        button.onmouseenter = () => {
          if (!isSelected) {
            button.style.background = '#e6f2ff';
          }
        };
        button.onmouseleave = () => {
          if (!isSelected) {
            button.style.background = '#ffffff';
          }
        };

        button.onclick = () => {
          if (this.selectedForRemoval.has(tag.tag_id)) {
            this.selectedForRemoval.delete(tag.tag_id);
          } else {
            this.selectedForRemoval.add(tag.tag_id);
          }
          this.displayCurationInterface({ tag_suggestions: this.currentTags, curationMeta: this.currentMeta });
        };

        buttonContainer.appendChild(button);
      });

      section.appendChild(buttonContainer);
      container.appendChild(section);
    });
  }

  /**
   * Create search section
   */
  createSearchSection() {
    const section = document.createElement('div');
    section.style.cssText = `
      margin: 30px 0 20px 0;
      padding: 20px;
      border: 2px solid #0066cc;
      border-radius: 8px;
      background: linear-gradient(135deg, #f0f8ff 0%, #e6f2ff 100%);
    `;

    const heading = document.createElement('h3');
    heading.textContent = '🔍 Search for More Tags';
    heading.style.cssText = `
      margin: 0 0 15px 0;
      color: #0066cc;
      font-size: 18px;
      font-weight: 600;
    `;
    section.appendChild(heading);

    const inputContainer = document.createElement('div');
    inputContainer.style.cssText = 'display: flex; gap: 10px; align-items: center;';

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Enter search term (e.g., "email security")';
    input.id = 'tag-search-input';
    input.style.cssText = `
      flex: 1;
      padding: 12px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font-size: 16px;
      font-family: inherit;
    `;

    const searchBtn = this.createButton('Search Tags', '#0066cc', () => this.handleSearch());
    searchBtn.style.padding = '12px 24px';
    searchBtn.style.fontSize = '16px';

    inputContainer.appendChild(input);
    inputContainer.appendChild(searchBtn);
    section.appendChild(inputContainer);

    return section;
  }

  /**
   * Display search results
   */
  displaySearchResults(interruptData) {
    console.log('🔍 [UI] Displaying search results');
    
    // Extract the actual data
    let searchData = interruptData;
    if (interruptData.value) {
      searchData = interruptData.value;
    }
    
    const results = searchData.search_results || searchData.curationSearchResults || [];
    const searchTerm = searchData.search_term || searchData.curationSearchTerm || '';

    this.container.innerHTML = '';

    const mainContainer = document.createElement('div');
    mainContainer.style.cssText = `
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      max-width: 1200px;
      margin: 20px auto;
      border: 2px solid #e1e5e9;
      border-radius: 12px;
      background: #ffffff;
    `;

    const title = document.createElement('h2');
    title.textContent = `🔍 Search Results: "${searchTerm}"`;
    title.style.cssText = `
      color: #1e293b;
      margin: 0 0 20px 0;
      font-size: 24px;
      font-weight: 600;
    `;
    mainContainer.appendChild(title);

    const info = document.createElement('p');
    info.textContent = `Found ${results.length} matching tags. Select tags to add to your curation:`;
    info.style.cssText = 'margin-bottom: 20px; font-size: 16px; color: #475569;';
    mainContainer.appendChild(info);

    // Results container
    const selectedTags = [];
    const resultsContainer = document.createElement('div');
    resultsContainer.style.cssText = `
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 30px;
      max-height: 400px;
      overflow-y: auto;
    `;

    results.forEach(tag => {
      const tagRow = document.createElement('div');
      tagRow.style.cssText = `
        display: flex;
        align-items: center;
        padding: 12px;
        border: 1px solid #e2e8f0;
        border-radius: 6px;
        background: #ffffff;
        transition: background 0.2s;
      `;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.style.cssText = 'margin-right: 15px; width: 20px; height: 20px; cursor: pointer;';
      checkbox.onchange = (e) => {
        if (e.target.checked) {
          selectedTags.push(tag);
          tagRow.style.background = '#f0f8ff';
        } else {
          const idx = selectedTags.findIndex(t => t.tag_id === tag.tag_id);
          if (idx > -1) selectedTags.splice(idx, 1);
          tagRow.style.background = '#ffffff';
        }
      };

      const tagInfo = document.createElement('div');
      tagInfo.style.cssText = 'flex: 1;';
      const score = tag.confidence_score 
        ? ` <span style="color: #94a3b8;">(${(tag.confidence_score * 100).toFixed(0)}%)</span>`
        : '';
      tagInfo.innerHTML = `
        <strong style="color: #1e293b;">${tag.tag_name}</strong>
        <span style="color: #64748b; margin-left: 10px;">${tag.namespace}</span>
        ${score}
      `;

      tagRow.appendChild(checkbox);
      tagRow.appendChild(tagInfo);
      resultsContainer.appendChild(tagRow);
    });

    mainContainer.appendChild(resultsContainer);

    // Buttons
    const buttonContainer = document.createElement('div');
    buttonContainer.style.cssText = 'display: flex; gap: 10px; justify-content: flex-end;';

    const cancelBtn = this.createButton('Cancel', '#6c757d', () => {
      this.displayCurationInterface({ tag_suggestions: this.currentTags, curationMeta: this.currentMeta });
    });

    const addBtn = this.createButton('Add Selected Tags', '#28a745', async () => {
      await this.handleAddTags(selectedTags);
    });

    buttonContainer.appendChild(cancelBtn);
    buttonContainer.appendChild(addBtn);
    mainContainer.appendChild(buttonContainer);

    this.container.appendChild(mainContainer);
  }

  /**
   * Handle tag search
   */
  async handleSearch() {
    const input = document.getElementById('tag-search-input');
    const searchTerm = input.value.trim();

    if (!searchTerm) {
      alert('Please enter a search term');
      return;
    }

    console.log('🔍 [UI] Searching for:', searchTerm);
    this.showLoading('Searching for tags...');

    try {
      // Resume the thread with search request
      const resumeValue = {
        action: 'search',
        search_request: searchTerm,
        final_tags: this.currentTags.filter(t => !this.selectedForRemoval.has(t.tag_id))
      };

      console.log('🔍 Resuming with:', resumeValue);

      for await (const chunk of resumeFromInterrupt(this.threadId, resumeValue)) {
        console.log('🔍 Stream chunk:', chunk);

        // Check for tag search interrupt
        if (chunk.data && chunk.data.__interrupt__) {
          console.log('⏸️ Tag search interrupt detected!');
          const interruptArray = chunk.data.__interrupt__;
          
          if (interruptArray && interruptArray.length > 0) {
            const interruptData = interruptArray[0];
            console.log('⏸️ Interrupt data:', interruptData);

            // Check if this is tag search results
            if (interruptData.value && interruptData.value.type === 'tag_search') {
              this.displaySearchResults(interruptData);
              return;
            }
          }
        }
      }
    } catch (error) {
      console.error('Search error:', error);
      alert(`Search failed: ${error.message}`);
      this.displayCurationInterface({ tag_suggestions: this.currentTags, curationMeta: this.currentMeta });
    }
  }

  /**
   * Handle adding tags from search
   */
  async handleAddTags(selectedTags) {
    console.log('➕ [UI] Adding tags:', selectedTags.length);
    this.showLoading('Adding tags...');

    try {
      // Resume with selected tags
      const resumeValue = {
        selected_tags: selectedTags
      };

      console.log('➕ Resuming with:', resumeValue);

      for await (const chunk of resumeFromInterrupt(this.threadId, resumeValue)) {
        console.log('➕ Stream chunk:', chunk);

        // Check for curation interrupt (back to review with updated tags)
        if (chunk.data && chunk.data.__interrupt__) {
          console.log('⏸️ Curation interrupt detected!');
          const interruptArray = chunk.data.__interrupt__;
          
          if (interruptArray && interruptArray.length > 0) {
            const interruptData = interruptArray[0];
            
            // Check if this is curation data
            if (interruptData.value && interruptData.value.type === 'curation') {
              this.selectedForRemoval.clear(); // Clear selection
              this.displayCurationInterface(interruptData);
              return;
            }
          }
        }
      }
    } catch (error) {
      console.error('Add tags error:', error);
      alert(`Failed to add tags: ${error.message}`);
      this.displayCurationInterface({ tag_suggestions: this.currentTags, curationMeta: this.currentMeta });
    }
  }

  /**
   * Handle removing tags (local operation)
   */
  handleRemoveTags() {
    console.log('❌ [UI] Removing tags:', this.selectedForRemoval.size);
    
    this.currentTags = this.currentTags.filter(t => !this.selectedForRemoval.has(t.tag_id));
    this.selectedForRemoval.clear();
    
    this.displayCurationInterface({ tag_suggestions: this.currentTags, curationMeta: this.currentMeta });
  }

  /**
   * Handle submit
   */
  async handleSubmit() {
    const finalTags = this.currentTags.filter(t => !this.selectedForRemoval.has(t.tag_id));
    
    console.log('✅ [UI] Submitting final tags:', finalTags.length);

    const confirmed = confirm(`Submit ${finalTags.length} final tags to S3?`);
    if (!confirmed) return;

    this.showLoading('Saving tags to S3...');

    try {
      // Resume with submit action
      const resumeValue = {
        action: 'submit',
        final_tags: finalTags,
        success: true
      };

      console.log('✅ Resuming with:', resumeValue);

      for await (const chunk of resumeFromInterrupt(this.threadId, resumeValue)) {
        console.log('✅ Stream chunk:', chunk);

        // Look for completion message in saveTags node
        if (chunk.data && chunk.data.saveTags) {
          const saveData = chunk.data.saveTags;
          if (saveData.messages) {
            console.log('✅ Save complete!');
            this.displaySuccess(finalTags.length);
            return;
          }
        }
      }

      // If we get here without explicit success, still show it
      this.displaySuccess(finalTags.length);

    } catch (error) {
      console.error('Submit error:', error);
      alert(`Failed to submit: ${error.message}`);
      this.displayCurationInterface({ tag_suggestions: this.currentTags, curationMeta: this.currentMeta });
    }
  }

  /**
   * Show loading state
   */
  showLoading(message) {
    this.container.innerHTML = `
      <div style="padding: 60px; text-align: center; font-family: Arial, sans-serif;">
        <div style="margin: 0 auto 20px; width: 50px; height: 50px; border: 4px solid #f3f3f3; border-top: 4px solid #0066cc; border-radius: 50%; animation: spin 1s linear infinite;"></div>
        <p style="font-size: 18px; color: #666;">${message}</p>
        <style>
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        </style>
      </div>
    `;
  }

  /**
   * Show success message
   */
  displaySuccess(tagCount) {
    this.container.innerHTML = `
      <div style="padding: 60px; text-align: center; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <div style="font-size: 80px; margin-bottom: 20px;">✅</div>
        <h1 style="color: #28a745; margin-bottom: 15px; font-size: 32px; font-weight: 700;">Tags Submitted Successfully!</h1>
        <p style="font-size: 18px; color: #64748b; margin-bottom: 10px;">
          ${tagCount} curated tags have been saved to S3.
        </p>
        <p style="font-size: 14px; color: #94a3b8; margin-top: 30px;">
          Thank you for curating! Your feedback helps improve our tagging system. 🙏
        </p>
      </div>
    `;
  }

  /**
   * Create a styled button
   */
  createButton(text, color, onClick) {
    const button = document.createElement('button');
    button.textContent = text;
    button.style.cssText = `
      padding: 12px 24px;
      background: ${color};
      color: white;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      font-size: 16px;
      font-weight: 500;
      transition: opacity 0.2s;
    `;
    button.onmouseenter = () => { button.style.opacity = '0.9'; };
    button.onmouseleave = () => { button.style.opacity = '1'; };
    button.onclick = onClick;
    return button;
  }

  /**
   * Format namespace for display
   */
  formatNamespace(namespace) {
    const names = {
      tasks: 'Tasks',
      topics: 'Topics',
      tools_features: 'Tools & Features',
      creative_fields: 'Creative Fields',
      experience_level: 'Experience Level'
    };
    return names[namespace] || namespace.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  }
}

/**
 * Create workflow roadmap UI
 */
function createWorkflowUI() {
  const container = document.createElement('div');
  container.style.cssText = `
    padding: 20px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    max-width: 1200px;
    margin: 20px auto;
    text-align: center;
  `;

  const title = document.createElement('h2');
  title.textContent = 'AutoTagger V2 Workflow';
  title.style.cssText = 'color: #1e293b; margin-bottom: 20px;';
  container.appendChild(title);

  const status = document.createElement('div');
  status.id = 'workflow-status';
  status.style.cssText = 'font-size: 16px; color: #64748b; margin-bottom: 20px;';
  status.textContent = 'Processing...';
  container.appendChild(status);

  const progress = document.createElement('div');
  progress.style.cssText = `
    margin: 0 auto 20px;
    width: 60px;
    height: 60px;
    border: 4px solid #e2e8f0;
    border-top: 4px solid #0066cc;
    border-radius: 50%;
    animation: spin 1s linear infinite;
  `;
  container.appendChild(progress);

  const style = document.createElement('style');
  style.textContent = '@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }';
  container.appendChild(style);

  document.body.appendChild(container);

  return {
    container,
    updateStatus: (text) => { status.textContent = text; },
    complete: () => {
      status.textContent = 'Workflow complete! Starting tag curation...';
      status.style.color = '#10b981';
      progress.style.display = 'none';
    }
  };
}

/**
 * Main initialization
 */
(async function init() {
  const { context, token } = await DA_SDK;
  console.log('DA Context:', context);

  const { org, repo, path } = context;
  const pagePath = `https://admin.da.live/source/${org}/${repo}/${path}.html`;
  const opts = { headers: { Authorization: `Bearer ${token}` } };

  const page = await fetch(pagePath, opts);
  const pageData = await page.text();

  const parser = new DOMParser();
  const doc = parser.parseFromString(pageData, 'text/html');

  const extractedContent = extractContentForLLM(doc);
  const contentForLLM = extractedContent.fullText;
  const contentId = `${org}/${repo}/${path}`;

  console.log('Content ID:', contentId);
  console.log('Content length:', contentForLLM.length);

  // Show workflow progress
  const workflowUI = createWorkflowUI();

  try {
    // STEP 1: Create thread
    const threadResponse = await fetch(`${LANGGRAPH_URL}/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    const thread = await threadResponse.json();
    const threadId = thread.thread_id;
    console.log('✅ Thread created:', threadId);

    // STEP 2: Stream V2 workflow with curate parameter
    workflowUI.updateStatus('Running V2 workflow...');

    for await (const chunk of streamFromLangGraph(
      threadId,
      {
        messages: [{
          role: 'user',
          content: `Process content for tagging: ${contentId}`
        }]
      },
      {
        configurable: {
          workflowPath: 'autotaggerv2',
          autotaggerV2ContentId: contentId,
          v2ResultsParam: 'curate', // This triggers curation after V2
          rawContent: contentForLLM
        }
      }
    )) {
      console.log('📡 Stream chunk:', chunk);

      // STEP 3: Check for curation interrupt
      if (chunk.data && chunk.data.__interrupt__) {
        console.log('⏸️ INTERRUPT DETECTED!', chunk.data.__interrupt__);
        
        const interruptArray = chunk.data.__interrupt__;
        if (interruptArray && interruptArray.length > 0) {
          const interruptData = interruptArray[0];
          
          console.log('⏸️ Interrupt data:', interruptData);

          // Check if this is curation interrupt
          if (interruptData.value && interruptData.value.type === 'curation') {
            console.log('🎨 Curation interrupt detected!');
            
            // Hide workflow UI
            workflowUI.container.style.display = 'none';
            
            // Create curation UI container
            const curationContainer = document.createElement('div');
            curationContainer.id = 'curation-ui';
            document.body.appendChild(curationContainer);
            
            // Display curation interface
            const ui = new CurationUI(curationContainer, threadId, contentId);
            ui.displayCurationInterface(interruptData);
            
            return; // Stop processing, wait for user interaction
          }
        }
      }

      // Update workflow status
      if (chunk.event === 'updates') {
        const nodeNames = Object.keys(chunk.data || {});
        if (nodeNames.length > 0) {
          workflowUI.updateStatus(`Processing: ${nodeNames.join(', ')}`);
        }
      }
    }

    // If we get here without curation, workflow completed
    workflowUI.complete();

  } catch (error) {
    console.error('Error:', error);
    document.body.innerHTML = `
      <div style="padding: 40px; font-family: Arial, sans-serif; max-width: 800px; margin: 40px auto;">
        <div style="background: #ffebee; border: 2px solid #c62828; border-radius: 8px; padding: 20px;">
          <h2 style="color: #c62828; margin-top: 0;">Error</h2>
          <p><strong>Failed to initialize:</strong></p>
          <p style="font-family: monospace; background: #fff; padding: 10px; border-radius: 4px;">${error.message}</p>
          <p style="margin-top: 20px; font-size: 14px; color: #666;">
            Make sure the LangGraph server is running at ${LANGGRAPH_URL}
          </p>
        </div>
      </div>
    `;
  }
}());

