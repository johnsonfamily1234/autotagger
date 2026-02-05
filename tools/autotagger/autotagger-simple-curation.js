// Import SDK
// eslint-disable-next-line import/no-unresolved
import DA_SDK from 'https://da.live/nx/utils/sdk.js';

const LANGGRAPH_URL = 'http://localhost:2024';

// Copy all helper functions from original autotagger.js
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
 * CREATE THREAD (NEW - Step 1)
 */
async function createThread() {
  console.log('📝 Creating thread...');
  
  const response = await fetch(`${LANGGRAPH_URL}/threads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });

  if (!response.ok) {
    throw new Error(`Failed to create thread: ${response.status}`);
  }

  const data = await response.json();
  console.log('✅ Thread created:', data.thread_id);
  
  return data.thread_id;
}

/**
 * STREAM V2 WORKFLOW (ORIGINAL - Keep as is)
 */
async function streamTagsFromLangGraph(threadId, content, title, onUpdate, onComplete, onError) {
  const STREAM_URL = `${LANGGRAPH_URL}/runs/stream`;

  const requestBody = {
    assistant_id: 'agent',
    thread_id: threadId,
    input: {
      messages: [{
        role: 'user',
        content: 'Process this content for tagging',
      }],
    },
    config: {
      configurable: {
        thread_id: threadId,
        workflowPath: 'raw_content', // KEEP THIS - it was working!
        content, // KEEP THIS - actual content text
        title,
        responseFormat: 'json',
      },
    },
    streamMode: ['values', 'updates'],
  };

  try {
    console.log('Starting stream with thread:', threadId);

    const response = await fetch(STREAM_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      throw new Error(`Stream request failed: ${response.status} ${response.statusText}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let lastState = null;
    let currentEvent = null;
    let currentDataLines = [];

    while (true) {
      const { value, done } = await reader.read();

      if (done) {
        console.log('Stream complete');
        onComplete(lastState);
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();

        if (!trimmed) {
          if (currentEvent && currentDataLines.length > 0) {
            const jsonString = currentDataLines.join('\n');
            try {
              const data = JSON.parse(jsonString);
              onUpdate({ event: currentEvent, data });
              if (data && typeof data === 'object') {
                lastState = data;
              }
            } catch (parseError) {
              console.error(`Parse error for ${currentEvent}:`, parseError.message);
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
          continue;
        }

        if (trimmed.startsWith(':')) {
          continue;
        }
      }
    }
  } catch (error) {
    console.error('Stream error:', error);
    onError(error);
  }
}

/**
 * TRIGGER CURATION (NEW - Step 2)
 * After V2 workflow completes, trigger curation on the same thread
 */
async function triggerCuration(threadId, aemId, product) {
  console.log('🎨 Triggering curation for:', aemId);

  const response = await fetch(`${LANGGRAPH_URL}/runs/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      assistant_id: 'agent',
      thread_id: threadId,
      input: {
        messages: [{
          role: 'user',
          content: `Curate existing tags for ${aemId}`
        }]
      },
      streamMode: ['values', 'updates']
    })
  });

  if (!response.ok) {
    throw new Error(`Curation failed: ${response.status}`);
  }

  return response;
}

/**
 * RESUME FROM INTERRUPT (NEW - Step 3)
 */
async function resumeFromInterrupt(threadId, resumeValue) {
  console.log('▶️  Resuming with:', resumeValue);

  const response = await fetch(`${LANGGRAPH_URL}/runs/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      assistant_id: 'agent',
      thread_id: threadId,
      input: null, // Important!
      command: { resume: resumeValue },
      streamMode: ['values', 'updates']
    })
  });

  if (!response.ok) {
    throw new Error(`Resume failed: ${response.status}`);
  }

  return response;
}

/**
 * PROCESS STREAM FOR INTERRUPTS (NEW - Step 4)
 */
async function processStreamForInterrupt(response) {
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
            
            // Check for interrupt
            if (data.__interrupt__) {
              console.log('⏸️  Interrupt detected!');
              return { hasInterrupt: true, data: data.__interrupt__[0] };
            }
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

  return { hasInterrupt: false };
}

/**
 * CURATION UI (NEW - Simplified from thread-curation.js)
 */
function createCurationUI(container, threadId, curationData) {
  const tags = curationData.value?.tag_suggestions || curationData.tag_suggestions || [];
  const meta = curationData.value?.curationMeta || curationData;
  
  let selectedForRemoval = new Set();

  function render() {
    container.innerHTML = '';

    const main = document.createElement('div');
    main.style.cssText = 'padding: 20px; font-family: Arial, sans-serif; max-width: 1200px; margin: 20px auto; border: 2px solid #e1e5e9; border-radius: 12px; background: #fff;';

    main.innerHTML = `
      <h2 style="margin: 0 0 20px 0; color: #1e293b;">🎨 Tag Curation</h2>
      <div style="background: #f8fafc; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
        <p><strong>Content:</strong> ${meta.aem_id || 'N/A'}</p>
        <p><strong>Product:</strong> ${meta.product || 'N/A'}</p>
        <p><strong>Total Tags:</strong> ${tags.length}</p>
      </div>
    `;

    // Group tags
    const byNamespace = tags.reduce((acc, tag) => {
      if (!acc[tag.namespace]) acc[tag.namespace] = [];
      acc[tag.namespace].push(tag);
      return acc;
    }, {});

    Object.entries(byNamespace).forEach(([namespace, nsTags]) => {
      const section = document.createElement('div');
      section.style.cssText = 'margin-bottom: 20px; padding: 15px; border: 1px solid #e2e8f0; border-radius: 8px; background: #f9fafb;';

      const heading = document.createElement('h3');
      heading.textContent = namespace.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
      heading.style.cssText = 'margin: 0 0 15px 0; color: #0066cc;';
      section.appendChild(heading);

      const btnContainer = document.createElement('div');
      btnContainer.style.cssText = 'display: flex; flex-wrap: wrap; gap: 8px;';

      nsTags.forEach(tag => {
        const isSelected = selectedForRemoval.has(tag.tag_id);
        const btn = document.createElement('button');
        btn.textContent = tag.tag_name;
        btn.style.cssText = `
          padding: 8px 16px;
          border: 2px solid ${isSelected ? '#dc3545' : '#0066cc'};
          border-radius: 20px;
          background: ${isSelected ? '#ffebee' : '#fff'};
          color: ${isSelected ? '#dc3545' : '#0066cc'};
          cursor: pointer;
          font-size: 14px;
        `;
        btn.onclick = () => {
          if (selectedForRemoval.has(tag.tag_id)) {
            selectedForRemoval.delete(tag.tag_id);
          } else {
            selectedForRemoval.add(tag.tag_id);
          }
          render();
        };
        btnContainer.appendChild(btn);
      });

      section.appendChild(btnContainer);
      main.appendChild(section);
    });

    // Remove button
    if (selectedForRemoval.size > 0) {
      const removeBtn = document.createElement('button');
      removeBtn.textContent = `❌ Remove ${selectedForRemoval.size} Selected`;
      removeBtn.style.cssText = 'padding: 10px 20px; background: #dc3545; color: white; border: none; border-radius: 5px; cursor: pointer; margin-bottom: 20px; margin-right: 10px;';
      removeBtn.onclick = () => {
        tags.forEach((tag, idx) => {
          if (selectedForRemoval.has(tag.tag_id)) {
            tags.splice(idx, 1);
          }
        });
        selectedForRemoval.clear();
        render();
      };
      main.appendChild(removeBtn);
    }

    // Search section
    const searchDiv = document.createElement('div');
    searchDiv.style.cssText = 'margin: 20px 0; padding: 20px; border: 2px solid #0066cc; border-radius: 8px; background: #f0f8ff;';
    searchDiv.innerHTML = `
      <h3 style="margin: 0 0 15px 0; color: #0066cc;">🔍 Search for More Tags</h3>
      <div style="display: flex; gap: 10px;">
        <input id="search-input" type="text" placeholder="Enter search term..." style="flex: 1; padding: 10px; border: 1px solid #ccc; border-radius: 5px; font-size: 16px;" />
        <button id="search-btn" style="padding: 10px 20px; background: #0066cc; color: white; border: none; border-radius: 5px; cursor: pointer;">Search</button>
      </div>
    `;
    main.appendChild(searchDiv);

    // Submit button
    const submitBtn = document.createElement('button');
    const finalCount = tags.filter(t => !selectedForRemoval.has(t.tag_id)).length;
    submitBtn.textContent = `✅ Submit Final Tags (${finalCount})`;
    submitBtn.style.cssText = 'padding: 12px 24px; background: #28a745; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 18px; font-weight: bold; margin-top: 20px;';
    submitBtn.onclick = async () => {
      const finalTags = tags.filter(t => !selectedForRemoval.has(t.tag_id));
      if (confirm(`Submit ${finalTags.length} tags to S3?`)) {
        await handleSubmit(threadId, finalTags, container);
      }
    };
    main.appendChild(submitBtn);

    container.appendChild(main);

    // Add event listener for search
    setTimeout(() => {
      document.getElementById('search-btn').onclick = async () => {
        const searchTerm = document.getElementById('search-input').value.trim();
        if (searchTerm) {
          await handleSearch(threadId, searchTerm, tags.filter(t => !selectedForRemoval.has(t.tag_id)), container);
        }
      };
    }, 0);
  }

  render();
}

/**
 * HANDLE SEARCH (NEW)
 */
async function handleSearch(threadId, searchTerm, currentTags, container) {
  console.log('🔍 Searching for:', searchTerm);
  
  container.innerHTML = '<div style="padding: 60px; text-align: center;"><p>Searching...</p></div>';

  try {
    const response = await resumeFromInterrupt(threadId, {
      action: 'search',
      search_request: searchTerm,
      final_tags: currentTags
    });

    const result = await processStreamForInterrupt(response);

    if (result.hasInterrupt) {
      const searchData = result.data.value || result.data;
      if (searchData.type === 'tag_search') {
        showSearchResults(threadId, searchData, currentTags, container);
      }
    }
  } catch (error) {
    console.error('Search error:', error);
    alert('Search failed: ' + error.message);
  }
}

/**
 * SHOW SEARCH RESULTS (NEW)
 */
function showSearchResults(threadId, searchData, currentTags, container) {
  const results = searchData.search_results || [];
  const searchTerm = searchData.search_term || '';
  
  container.innerHTML = '';

  const main = document.createElement('div');
  main.style.cssText = 'padding: 20px; font-family: Arial, sans-serif; max-width: 1200px; margin: 20px auto; border: 2px solid #e1e5e9; border-radius: 12px; background: #fff;';

  const title = document.createElement('h2');
  title.textContent = `🔍 Search Results: "${searchTerm}"`;
  title.style.cssText = 'margin: 0 0 20px 0; color: #1e293b;';
  main.appendChild(title);

  const info = document.createElement('p');
  info.textContent = `Found ${results.length} tags. Select to add:`;
  info.style.marginBottom = '20px';
  main.appendChild(info);

  const selectedTags = [];
  const resultsDiv = document.createElement('div');
  resultsDiv.style.cssText = 'max-height: 400px; overflow-y: auto; margin-bottom: 20px;';

  results.forEach(tag => {
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; align-items: center; padding: 10px; border: 1px solid #e2e8f0; margin-bottom: 5px; border-radius: 5px;';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.style.cssText = 'margin-right: 15px; width: 20px; height: 20px;';
    cb.onchange = (e) => {
      if (e.target.checked) selectedTags.push(tag);
      else selectedTags.splice(selectedTags.indexOf(tag), 1);
    };

    const info = document.createElement('span');
    info.innerHTML = `<strong>${tag.tag_name}</strong> <span style="color: #666;">(${tag.namespace})</span>`;

    row.appendChild(cb);
    row.appendChild(info);
    resultsDiv.appendChild(row);
  });

  main.appendChild(resultsDiv);

  const btnDiv = document.createElement('div');
  btnDiv.style.cssText = 'display: flex; gap: 10px;';

  const addBtn = document.createElement('button');
  addBtn.textContent = 'Add Selected';
  addBtn.style.cssText = 'padding: 10px 20px; background: #28a745; color: white; border: none; border-radius: 5px; cursor: pointer;';
  addBtn.onclick = async () => {
    if (selectedTags.length === 0) {
      alert('Please select at least one tag');
      return;
    }
    await handleAddTags(threadId, selectedTags, container);
  };

  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = 'Cancel';
  cancelBtn.style.cssText = 'padding: 10px 20px; background: #6c757d; color: white; border: none; border-radius: 5px; cursor: pointer;';
  cancelBtn.onclick = async () => {
    // Go back by resuming with no selection
    await handleAddTags(threadId, [], container);
  };

  btnDiv.appendChild(addBtn);
  btnDiv.appendChild(cancelBtn);
  main.appendChild(btnDiv);

  container.appendChild(main);
}

/**
 * HANDLE ADD TAGS (NEW)
 */
async function handleAddTags(threadId, selectedTags, container) {
  console.log('➕ Adding tags:', selectedTags.length);
  
  container.innerHTML = '<div style="padding: 60px; text-align: center;"><p>Updating tags...</p></div>';

  try {
    const response = await resumeFromInterrupt(threadId, {
      selected_tags: selectedTags
    });

    const result = await processStreamForInterrupt(response);

    if (result.hasInterrupt && result.data.value?.type === 'curation') {
      createCurationUI(container, threadId, result.data);
    }
  } catch (error) {
    console.error('Add tags error:', error);
    alert('Failed to add tags: ' + error.message);
  }
}

/**
 * HANDLE SUBMIT (NEW)
 */
async function handleSubmit(threadId, finalTags, container) {
  console.log('✅ Submitting:', finalTags.length);
  
  container.innerHTML = '<div style="padding: 60px; text-align: center;"><p>Saving to S3...</p></div>';

  try {
    const response = await resumeFromInterrupt(threadId, {
      action: 'submit',
      final_tags: finalTags,
      success: true
    });

    // Process stream to completion
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
    }

    // Show success
    container.innerHTML = `
      <div style="padding: 60px; text-align: center; font-family: Arial, sans-serif;">
        <div style="font-size: 80px; margin-bottom: 20px;">✅</div>
        <h1 style="color: #28a745; margin-bottom: 15px;">Tags Submitted!</h1>
        <p style="font-size: 18px; color: #64748b;">${finalTags.length} curated tags saved to S3.</p>
        <p style="font-size: 14px; color: #94a3b8; margin-top: 30px;">Thank you for curating! 🙏</p>
      </div>
    `;
  } catch (error) {
    console.error('Submit error:', error);
    alert('Failed to submit: ' + error.message);
  }
}

// Keep the original workflow UI from autotagger.js (lines 583-1017)
// I'll inline a simplified version here
function createWorkflowRoadmapUI() {
  const container = document.createElement('div');
  container.style.cssText = 'padding: 20px; text-align: center; max-width: 1200px; margin: 20px auto; border: 2px solid #e1e5e9; border-radius: 12px; background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);';
  
  const title = document.createElement('h2');
  title.textContent = 'AutoTagger V2 Workflow';
  container.appendChild(title);

  const status = document.createElement('div');
  status.id = 'status';
  status.textContent = 'Processing...';
  status.style.cssText = 'font-size: 16px; margin: 20px 0; color: #64748b;';
  container.appendChild(status);

  document.body.appendChild(container);

  return {
    container,
    updateStatus: (text) => { status.textContent = text; },
    complete: () => { status.textContent = 'Workflow complete!'; status.style.color = '#10b981'; }
  };
}

/**
 * MAIN INIT (MODIFIED to use threads and trigger curation)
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
  const documentTitle = doc.querySelector('title')?.textContent || contentId;

  console.log('Content length:', contentForLLM.length);

  const workflowUI = createWorkflowRoadmapUI();

  try {
    // NEW: Step 1 - Create thread
    const threadId = await createThread();
    workflowUI.updateStatus('Running V2 workflow...');

    // ORIGINAL: Step 2 - Stream V2 workflow (keep as is!)
    const processedIds = new Set();
    let finalState = null;

    await streamTagsFromLangGraph(
      threadId,
      contentForLLM, // KEEP - actual content
      documentTitle,
      (chunk) => {
        // Original update handling
        if (chunk.event === 'values' && chunk.data) {
          finalState = chunk.data;
          
          if (chunk.data.messages) {
            chunk.data.messages.forEach((msg) => {
              if (msg.type === 'ai' && msg.id && !processedIds.has(msg.id)) {
                processedIds.add(msg.id);
                if (msg.content) {
                  workflowUI.updateStatus(msg.content.substring(0, 100));
                }
              }
            });
          }
        }
      },
      async (lastState) => {
        // NEW: Step 3 - After V2 completes, trigger curation
        console.log('✅ V2 workflow complete, starting curation...');
        workflowUI.complete();
        
        // Hide workflow UI
        workflowUI.container.style.display = 'none';

        // Create curation container
        const curationContainer = document.createElement('div');
        curationContainer.id = 'curation-ui';
        document.body.appendChild(curationContainer);

        // Trigger curation on the same thread
        const curationResponse = await triggerCuration(threadId, contentId, extractedContent.metadata.product || 'unknown');
        const curationResult = await processStreamForInterrupt(curationResponse);

        if (curationResult.hasInterrupt && curationResult.data.value?.type === 'curation') {
          console.log('🎨 Curation interrupt received!');
          createCurationUI(curationContainer, threadId, curationResult.data);
        } else {
          console.warn('No curation interrupt received');
          curationContainer.innerHTML = '<div style="padding: 40px;">Curation not available</div>';
        }
      },
      (error) => {
        console.error('Stream error:', error);
        workflowUI.updateStatus('Error: ' + error.message);
      }
    );

  } catch (error) {
    console.error('Error:', error);
    document.body.innerHTML = `
      <div style="padding: 40px; text-align: center;">
        <h2 style="color: #c62828;">Error</h2>
        <p>${error.message}</p>
        <p style="font-size: 14px; color: #666;">Make sure LangGraph server is running at ${LANGGRAPH_URL}</p>
      </div>
    `;
  }
}());

