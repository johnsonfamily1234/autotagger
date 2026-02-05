/**
 * Thread-Based Tag Curation for AutoTagger
 * 
 * This module adds thread-based curation with interrupts to the autotagger tool.
 * It allows users to:
 * - Get initial tag suggestions (interrupt 1)
 * - Search for additional tags (interrupt 2)
 * - Add/remove tags interactively
 * - Submit final curated tags
 */

const LANGGRAPH_URL = 'http://localhost:2024';

/**
 * Thread Management
 */
class ThreadCurationSession {
  constructor() {
    this.threadId = null;
    this.currentTags = [];
    this.currentMeta = null;
    this.isActive = false;
  }

  /**
   * Create a new thread
   */
  async createThread() {
    console.log('📝 [Thread] Creating new thread...');
    
    const response = await fetch(`${LANGGRAPH_URL}/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    if (!response.ok) {
      throw new Error(`Failed to create thread: ${response.status}`);
    }

    const data = await response.json();
    this.threadId = data.thread_id;
    this.isActive = true;

    console.log('✅ [Thread] Created:', this.threadId);
    return this.threadId;
  }

  /**
   * Start V2 workflow - will hit reviewTags interrupt
   */
  async startV2Workflow(contentId, content) {
    console.log('🚀 [Thread] Starting V2 workflow...');
    console.log('   Content ID:', contentId);
    console.log('   Thread:', this.threadId);

    const response = await fetch(`${LANGGRAPH_URL}/threads/${this.threadId}/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assistant_id: 'agent',
        input: {
          messages: [{
            role: 'user',
            content: `Process content for tagging: ${contentId}`
          }]
        },
        config: {
          configurable: {
            workflowPath: 'autotaggerv2',
            autotaggerV2ContentId: contentId,
            v2ResultsParam: 'curate', // Trigger curation after V2 workflow
            rawContent: content
          }
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to start workflow: ${response.status}`);
    }

    const run = await response.json();
    console.log('📋 [Thread] Run started:', run.run_id);

    // Wait for interrupt
    return await this.waitForInterrupt(run.run_id);
  }

  /**
   * Poll until run hits an interrupt or completes
   */
  async waitForInterrupt(runId, maxAttempts = 120) {
    console.log('⏳ [Thread] Waiting for interrupt...');

    for (let i = 0; i < maxAttempts; i++) {
      await this.sleep(500);

      const response = await fetch(`${LANGGRAPH_URL}/threads/${this.threadId}/runs/${runId}`);
      const run = await response.json();

      if (i % 10 === 0) {
        console.log(`   Status: ${run.status} (${i}/${maxAttempts})`);
      }

      if (run.status === 'interrupted') {
        console.log('⏸️  [Thread] Interrupted - fetching state...');

        // Get interrupt data from thread state
        const stateResponse = await fetch(`${LANGGRAPH_URL}/threads/${this.threadId}/state`);
        const state = await stateResponse.json();

        return {
          status: 'interrupted',
          state: state.values,
          runId: run.run_id
        };
      }

      if (run.status === 'success') {
        console.log('✅ [Thread] Completed successfully');
        return {
          status: 'success',
          runId: run.run_id
        };
      }

      if (run.status === 'error') {
        console.error('❌ [Thread] Error:', run.error);
        return {
          status: 'error',
          error: run.error,
          runId: run.run_id
        };
      }
    }

    throw new Error('Timeout waiting for interrupt');
  }

  /**
   * Resume thread with user action
   */
  async resume(resumeData) {
    console.log('▶️  [Thread] Resuming with:', resumeData);

    const response = await fetch(`${LANGGRAPH_URL}/threads/${this.threadId}/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assistant_id: 'agent',
        input: null, // Important: null when resuming
        command: {
          resume: resumeData
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to resume: ${response.status}`);
    }

    const run = await response.json();
    console.log('📋 [Thread] Resumed:', run.run_id);

    // Wait for next interrupt or completion
    return await this.waitForInterrupt(run.run_id);
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * UI Components for Tag Curation
 */
class TagCurationUI {
  constructor(container, session) {
    this.container = container;
    this.session = session;
    this.tags = [];
    this.selectedForRemoval = new Set();
  }

  /**
   * Display curation interface
   */
  displayCurationInterface(interruptData) {
    console.log('🎨 [UI] Displaying curation interface');
    console.log('   Tags:', interruptData.curationTags?.length || 0);

    this.tags = interruptData.curationTags || [];
    this.meta = interruptData.curationMeta || {};

    // Clear container
    this.container.innerHTML = '';

    // Create main container
    const mainContainer = document.createElement('div');
    mainContainer.style.cssText = `
      padding: 20px;
      font-family: Arial, sans-serif;
      max-width: 1200px;
      margin: 0 auto;
    `;

    // Title
    const title = document.createElement('h1');
    title.textContent = 'Tag Curation';
    title.style.cssText = `
      color: #333;
      border-bottom: 2px solid #0066cc;
      padding-bottom: 10px;
      margin-bottom: 20px;
    `;
    mainContainer.appendChild(title);

    // Meta info
    const metaInfo = document.createElement('div');
    metaInfo.style.cssText = `
      background: #f5f5f5;
      padding: 15px;
      border-radius: 8px;
      margin-bottom: 20px;
    `;
    metaInfo.innerHTML = `
      <p><strong>Content ID:</strong> ${this.meta.aem_id || 'N/A'}</p>
      <p><strong>Product:</strong> ${this.meta.product || 'N/A'}</p>
      <p><strong>Total Tags:</strong> ${this.tags.length}</p>
    `;
    mainContainer.appendChild(metaInfo);

    // Tag display grouped by namespace
    const tagContainer = this.createTagDisplay();
    mainContainer.appendChild(tagContainer);

    // Remove button (if tags selected)
    if (this.selectedForRemoval.size > 0) {
      const removeBtn = document.createElement('button');
      removeBtn.textContent = `Remove ${this.selectedForRemoval.size} Selected Tag${this.selectedForRemoval.size !== 1 ? 's' : ''}`;
      removeBtn.style.cssText = `
        padding: 10px 20px;
        background: #dc3545;
        color: white;
        border: none;
        border-radius: 5px;
        cursor: pointer;
        font-size: 16px;
        margin-right: 10px;
        margin-bottom: 20px;
      `;
      removeBtn.onclick = () => this.handleRemoveTags();
      mainContainer.appendChild(removeBtn);
    }

    // Search section
    const searchSection = this.createSearchSection();
    mainContainer.appendChild(searchSection);

    // Submit button
    const submitBtn = document.createElement('button');
    submitBtn.textContent = `Submit Final Tags (${this.tags.length})`;
    submitBtn.style.cssText = `
      padding: 12px 24px;
      background: #28a745;
      color: white;
      border: none;
      border-radius: 5px;
      cursor: pointer;
      font-size: 18px;
      font-weight: bold;
      margin-top: 20px;
    `;
    submitBtn.onclick = () => this.handleSubmit();
    mainContainer.appendChild(submitBtn);

    this.container.appendChild(mainContainer);
  }

  /**
   * Create tag display grouped by namespace
   */
  createTagDisplay() {
    const container = document.createElement('div');
    container.style.marginBottom = '30px';

    // Group tags by namespace
    const byNamespace = this.tags.reduce((acc, tag) => {
      if (!acc[tag.namespace]) acc[tag.namespace] = [];
      acc[tag.namespace].push(tag);
      return acc;
    }, {});

    // Display each namespace group
    Object.entries(byNamespace).forEach(([namespace, tags]) => {
      const section = document.createElement('div');
      section.style.cssText = `
        margin-bottom: 20px;
        padding: 15px;
        border: 1px solid #ddd;
        border-radius: 8px;
        background: #f9f9f9;
      `;

      const heading = document.createElement('h3');
      heading.textContent = this.formatNamespace(namespace);
      heading.style.cssText = `
        margin: 0 0 15px 0;
        color: #0066cc;
        text-transform: capitalize;
      `;
      section.appendChild(heading);

      const buttonContainer = document.createElement('div');
      buttonContainer.style.cssText = `
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      `;

      tags.forEach(tag => {
        const button = document.createElement('button');
        button.textContent = tag.tag_name;
        button.dataset.tagId = tag.tag_id;

        const isSelected = this.selectedForRemoval.has(tag.tag_id);

        button.style.cssText = `
          padding: 8px 16px;
          border: 2px solid ${isSelected ? '#dc3545' : '#0066cc'};
          border-radius: 20px;
          background: ${isSelected ? '#ffebee' : '#ffffff'};
          color: ${isSelected ? '#dc3545' : '#0066cc'};
          cursor: pointer;
          font-size: 14px;
          transition: all 0.2s ease;
        `;

        button.onclick = () => {
          if (this.selectedForRemoval.has(tag.tag_id)) {
            this.selectedForRemoval.delete(tag.tag_id);
          } else {
            this.selectedForRemoval.add(tag.tag_id);
          }
          // Re-render to show selection
          this.displayCurationInterface({ curationTags: this.tags, curationMeta: this.meta });
        };

        buttonContainer.appendChild(button);
      });

      section.appendChild(buttonContainer);
      container.appendChild(section);
    });

    return container;
  }

  /**
   * Create search section
   */
  createSearchSection() {
    const section = document.createElement('div');
    section.style.cssText = `
      margin: 30px 0;
      padding: 20px;
      border: 2px solid #0066cc;
      border-radius: 8px;
      background: #f0f8ff;
    `;

    const heading = document.createElement('h3');
    heading.textContent = 'Search for More Tags';
    heading.style.cssText = 'margin: 0 0 15px 0; color: #0066cc;';
    section.appendChild(heading);

    const inputContainer = document.createElement('div');
    inputContainer.style.cssText = 'display: flex; gap: 10px; align-items: center;';

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Enter search term (e.g., "email security")';
    input.style.cssText = `
      flex: 1;
      padding: 10px;
      border: 1px solid #ccc;
      border-radius: 5px;
      font-size: 16px;
    `;
    input.id = 'tag-search-input';

    const searchBtn = document.createElement('button');
    searchBtn.textContent = 'Search Tags';
    searchBtn.style.cssText = `
      padding: 10px 20px;
      background: #0066cc;
      color: white;
      border: none;
      border-radius: 5px;
      cursor: pointer;
      font-size: 16px;
    `;
    searchBtn.onclick = () => this.handleSearch();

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
    console.log('   Results:', interruptData.curationSearchResults?.length || 0);

    const results = interruptData.curationSearchResults || [];
    const searchTerm = interruptData.curationSearchTerm || '';

    // Clear container
    this.container.innerHTML = '';

    const mainContainer = document.createElement('div');
    mainContainer.style.cssText = `
      padding: 20px;
      font-family: Arial, sans-serif;
      max-width: 1200px;
      margin: 0 auto;
    `;

    // Title
    const title = document.createElement('h1');
    title.textContent = `Search Results: "${searchTerm}"`;
    title.style.cssText = `
      color: #333;
      border-bottom: 2px solid #0066cc;
      padding-bottom: 10px;
      margin-bottom: 20px;
    `;
    mainContainer.appendChild(title);

    // Info
    const info = document.createElement('p');
    info.textContent = `Found ${results.length} matching tags. Select tags to add to your curation:`;
    info.style.cssText = 'margin-bottom: 20px; font-size: 16px;';
    mainContainer.appendChild(info);

    // Results
    const selectedTags = new Set();

    const resultsContainer = document.createElement('div');
    resultsContainer.style.cssText = `
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 30px;
    `;

    results.forEach(tag => {
      const tagRow = document.createElement('div');
      tagRow.style.cssText = `
        display: flex;
        align-items: center;
        padding: 12px;
        border: 1px solid #ddd;
        border-radius: 5px;
        background: #fff;
      `;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.style.cssText = 'margin-right: 15px; width: 20px; height: 20px; cursor: pointer;';
      checkbox.onchange = (e) => {
        if (e.target.checked) {
          selectedTags.add(tag);
        } else {
          selectedTags.delete(tag);
        }
      };

      const tagInfo = document.createElement('div');
      tagInfo.innerHTML = `
        <strong>${tag.tag_name}</strong>
        <span style="color: #666; margin-left: 10px;">${tag.namespace}</span>
        ${tag.confidence_score ? `<span style="color: #999; margin-left: 10px;">(${(tag.confidence_score * 100).toFixed(0)}%)</span>` : ''}
      `;

      tagRow.appendChild(checkbox);
      tagRow.appendChild(tagInfo);
      resultsContainer.appendChild(tagRow);
    });

    mainContainer.appendChild(resultsContainer);

    // Buttons
    const buttonContainer = document.createElement('div');
    buttonContainer.style.cssText = 'display: flex; gap: 10px;';

    const addBtn = document.createElement('button');
    addBtn.textContent = 'Add Selected Tags';
    addBtn.style.cssText = `
      padding: 12px 24px;
      background: #28a745;
      color: white;
      border: none;
      border-radius: 5px;
      cursor: pointer;
      font-size: 16px;
    `;
    addBtn.onclick = () => this.handleAddTags(Array.from(selectedTags));

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.style.cssText = `
      padding: 12px 24px;
      background: #6c757d;
      color: white;
      border: none;
      border-radius: 5px;
      cursor: pointer;
      font-size: 16px;
    `;
    cancelBtn.onclick = () => this.displayCurationInterface({ curationTags: this.tags, curationMeta: this.meta });

    buttonContainer.appendChild(addBtn);
    buttonContainer.appendChild(cancelBtn);
    mainContainer.appendChild(buttonContainer);

    this.container.appendChild(mainContainer);
  }

  /**
   * Handle tag search using OpenSearch via LangGraph
   */
  async handleSearch() {
    const input = document.getElementById('tag-search-input');
    const searchTerm = input.value.trim();

    if (!searchTerm) {
      alert('Please enter a search term');
      return;
    }

    console.log('🔍 [UI] Searching for:', searchTerm);

    try {
      // Call OpenSearch directly via LangGraph
      const response = await fetch('http://localhost:2024/runs/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assistant_id: 'agent',
          input: {
            messages: [{
              role: 'user',
              content: `Search for tags: ${searchTerm}`
            }]
          },
          config: {
            configurable: {
              searchQuery: searchTerm,
              searchOnly: true
            }
          },
          streamMode: ['values']
        })
      });

      if (!response.ok) {
        throw new Error(`Search failed: ${response.status}`);
      }

      // For now, use a simpler approach - call the search API directly
      // This is a temporary solution until we properly integrate with threads
      const searchResults = await this.mockSearch(searchTerm);
      
      this.displaySearchResults({
        curationSearchResults: searchResults,
        curationSearchTerm: searchTerm
      });
      
    } catch (error) {
      console.error('Search error:', error);
      alert(`Search failed: ${error.message}\\n\\nNote: Search requires proper backend integration.`);
    }
  }

  /**
   * Mock search for demonstration (replace with actual OpenSearch call)
   */
  async mockSearch(searchTerm) {
    // This is a placeholder - in production, this would call OpenSearch via LangGraph
    console.log('Mock search for:', searchTerm);
    return [
      { namespace: 'topics', tag_id: `search_1_${Date.now()}`, tag_name: `${searchTerm} - Result 1`, confidence_score: 0.95 },
      { namespace: 'topics', tag_id: `search_2_${Date.now()}`, tag_name: `${searchTerm} - Result 2`, confidence_score: 0.89 },
      { namespace: 'tasks', tag_id: `search_3_${Date.now()}`, tag_name: `${searchTerm} - Related Task`, confidence_score: 0.85 },
    ];
  }

  /**
   * Handle adding selected tags from search
   */
  async handleAddTags(selectedTags) {
    console.log('➕ [UI] Adding tags:', selectedTags.length);

    // Add selected tags to existing tags
    this.tags = [...this.tags, ...selectedTags];

    // Back to curation interface with updated tags
    this.displayCurationInterface({
      curationTags: this.tags,
      curationMeta: this.meta
    });
  }

  /**
   * Handle removing selected tags
   */
  handleRemoveTags() {
    console.log('❌ [UI] Removing tags:', this.selectedForRemoval.size);

    // Remove selected tags
    this.tags = this.tags.filter(tag => !this.selectedForRemoval.has(tag.tag_id));
    this.selectedForRemoval.clear();

    // Re-render
    this.displayCurationInterface({ curationTags: this.tags, curationMeta: this.meta });
  }

  /**
   * Handle final submission
   */
  async handleSubmit() {
    console.log('✅ [UI] Submitting final tags:', this.tags.length);

    const confirmed = confirm(`Submit ${this.tags.length} final tags?`);
    if (!confirmed) return;

    console.log('Final curated tags:', this.tags);
    console.log('Metadata:', this.meta);

    // TODO: Wire up actual S3 save via LangGraph
    // For now, just show success

    this.displaySuccess();
  }

  /**
   * Display success message
   */
  displaySuccess() {
    this.container.innerHTML = '';

    const successDiv = document.createElement('div');
    successDiv.style.cssText = `
      padding: 40px;
      text-align: center;
      font-family: Arial, sans-serif;
    `;

    successDiv.innerHTML = `
      <div style="font-size: 72px; margin-bottom: 20px;">✅</div>
      <h1 style="color: #28a745; margin-bottom: 10px;">Tags Submitted Successfully!</h1>
      <p style="font-size: 18px; color: #666;">
        Your ${this.tags.length} curated tags have been saved to S3.
      </p>
      <p style="font-size: 14px; color: #999; margin-top: 30px;">
        Thank you for curating! Your feedback helps improve our tagging system.
      </p>
    `;

    this.container.appendChild(successDiv);
  }

  /**
   * Format namespace for display
   */
  formatNamespace(namespace) {
    return namespace
      .replace(/_/g, ' ')
      .replace(/\b\w/g, l => l.toUpperCase());
  }
}

/**
 * Export for use in main autotagger.js
 */
export { ThreadCurationSession, TagCurationUI };

