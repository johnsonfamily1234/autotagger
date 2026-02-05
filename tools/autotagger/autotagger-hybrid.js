// Import SDK
// eslint-disable-next-line import/no-unresolved
import DA_SDK from 'https://da.live/nx/utils/sdk.js';

// Import thread curation for the interactive part
import { ThreadCurationSession, TagCurationUI } from './thread-curation.js';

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
 * Create SVG icon for workflow steps
 */
function createWorkflowIcon(type) {
  const iconMap = {
    setup: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="12" cy="12" r="3"/>
      <path d="M12 1v6m0 6v6m11-7h-6m-6 0H1m15.5-6.5l-4.2 4.2M7.7 16.3l-4.2 4.2m0-8.4l4.2 4.2m8.4 4.2l4.2-4.2"/>
    </svg>`,
    themes: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/>
      <circle cx="12" cy="13" r="3"/>
    </svg>`,
    product: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/>
      <line x1="7" y1="7" x2="7.01" y2="7"/>
    </svg>`,
    tags: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
      <path d="M9 14l2 2 4-4"/>
    </svg>`,
    classify: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <polygon points="12,2 2,7 12,12 22,7 12,2"/>
      <polyline points="2,17 12,22 22,17"/>
      <polyline points="2,12 12,17 22,12"/>
    </svg>`,
    validate: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M9 12l2 2 4-4"/>
      <path d="M21 12c-1.5 0-3-1-3-3s1.5-3 3-3 3 1 3 3-1.5 3-3 3"/>
      <path d="M3 12c1.5 0 3-1 3-3s-1.5-3-3-3-3 1-3 3 1.5 3 3 3"/>
    </svg>`,
  };
  return iconMap[type] || iconMap.setup;
}

/**
 * Create workflow roadmap UI (from original autotagger.js)
 */
function createWorkflowRoadmapUI() {
  const workflowSteps = [
    { id: 'setup', label: 'Setup', description: 'Workflow Setup' },
    { id: 'themes', label: 'Extract', description: 'Theme Extraction' },
    { id: 'product', label: 'Infer', description: 'Product Inference' },
    { id: 'tags', label: 'Retrieve', description: 'Tag Retrieval' },
    { id: 'classify', label: 'Classify', description: 'LLM Classification' },
    { id: 'validate', label: 'Validate', description: 'Final Validation' },
  ];

  const container = document.createElement('div');
  container.style.cssText = `
    padding: 30px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    max-width: 1200px;
    margin: 20px auto;
    border: 2px solid #e1e5e9;
    border-radius: 12px;
    background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
  `;

  const title = document.createElement('h2');
  title.textContent = 'AutoTagger Workflow Progress';
  title.style.cssText = `
    color: #1e293b;
    margin: 0 0 30px 0;
    text-align: center;
    font-size: 24px;
    font-weight: 600;
  `;
  container.appendChild(title);

  const roadmapContainer = document.createElement('div');
  roadmapContainer.style.cssText = `
    display: flex;
    justify-content: space-between;
    align-items: center;
    position: relative;
    margin-bottom: 30px;
    padding: 0 20px;
  `;

  const connectingLine = document.createElement('div');
  connectingLine.style.cssText = `
    position: absolute;
    top: 30px;
    left: 0;
    right: 0;
    height: 3px;
    background: #e2e8f0;
    z-index: 1;
    border-radius: 2px;
    margin: 0 calc(100% / 12);
  `;
  roadmapContainer.appendChild(connectingLine);

  const progressLine = document.createElement('div');
  progressLine.style.cssText = `
    position: absolute;
    top: 30px;
    left: calc(100% / 12);
    width: 0%;
    height: 3px;
    background: linear-gradient(90deg, #10b981, #059669);
    z-index: 2;
    border-radius: 2px;
    transition: width 0.6s ease-in-out;
  `;
  roadmapContainer.appendChild(progressLine);

  const stepElements = [];

  workflowSteps.forEach((step) => {
    const stepElement = document.createElement('div');
    stepElement.style.cssText = `
      display: flex;
      flex-direction: column;
      align-items: center;
      z-index: 3;
      position: relative;
    `;

    const iconContainer = document.createElement('div');
    iconContainer.style.cssText = `
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background: #f8fafc;
      border: 3px solid #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 12px;
      position: relative;
      transition: all 0.3s ease;
    `;

    const icon = document.createElement('div');
    icon.innerHTML = createWorkflowIcon(step.id);
    icon.style.cssText = `
      width: 24px;
      height: 24px;
      color: #64748b;
      transition: color 0.3s ease;
    `;
    iconContainer.appendChild(icon);

    const statusIndicator = document.createElement('div');
    statusIndicator.style.cssText = `
      position: absolute;
      top: -5px;
      right: -5px;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      transform: scale(0.5);
      transition: all 0.3s ease;
    `;
    iconContainer.appendChild(statusIndicator);

    const label = document.createElement('div');
    label.textContent = step.label;
    label.style.cssText = `
      font-size: 14px;
      font-weight: 600;
      color: #64748b;
      text-align: center;
      margin-bottom: 4px;
      transition: color 0.3s ease;
    `;

    const description = document.createElement('div');
    description.textContent = step.description;
    description.style.cssText = `
      font-size: 12px;
      color: #94a3b8;
      text-align: center;
      max-width: 80px;
      line-height: 1.3;
    `;

    stepElement.appendChild(iconContainer);
    stepElement.appendChild(label);
    stepElement.appendChild(description);
    roadmapContainer.appendChild(stepElement);

    stepElements.push({ element: stepElement, iconContainer, icon, statusIndicator, label, description, step });
  });

  container.appendChild(roadmapContainer);

  const statusText = document.createElement('div');
  statusText.textContent = 'Initializing workflow...';
  statusText.style.cssText = `
    text-align: center;
    font-size: 16px;
    color: #475569;
    margin-bottom: 20px;
    font-weight: 500;
  `;
  container.appendChild(statusText);

  document.body.appendChild(container);

  let completedSteps = 0;

  return {
    container,
    setStepInProgress: (stepIndex) => {
      if (stepIndex >= 0 && stepIndex < stepElements.length) {
        const { iconContainer, icon, statusIndicator, label } = stepElements[stepIndex];
        iconContainer.style.background = '#dbeafe';
        iconContainer.style.borderColor = '#3b82f6';
        icon.style.color = '#3b82f6';
        label.style.color = '#3b82f6';
        statusIndicator.innerHTML = `
          <div style="width: 16px; height: 16px; border: 2px solid #3b82f6; border-top: 2px solid transparent; border-radius: 50%; animation: spin 1s linear infinite;"></div>
          <style>@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }</style>
        `;
        statusIndicator.style.background = '#ffffff';
        statusIndicator.style.opacity = '1';
        statusIndicator.style.transform = 'scale(1)';
        statusText.textContent = `Processing: ${stepElements[stepIndex].step.description}`;
      }
    },
    setStepComplete: (stepIndex) => {
      if (stepIndex >= 0 && stepIndex < stepElements.length) {
        completedSteps = Math.max(completedSteps, stepIndex + 1);
        const { iconContainer, icon, statusIndicator, label } = stepElements[stepIndex];
        iconContainer.style.background = '#d1fae5';
        iconContainer.style.borderColor = '#10b981';
        icon.style.color = '#10b981';
        label.style.color = '#10b981';
        statusIndicator.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3">
            <polyline points="20,6 9,17 4,12"/>
          </svg>
        `;
        statusIndicator.style.background = '#10b981';
        statusIndicator.style.opacity = '1';
        statusIndicator.style.transform = 'scale(1)';
        const totalSteps = stepElements.length;
        const maxWidth = 100 - (200 / 12);
        const progressWidth = stepIndex === 0 ? 0 : (stepIndex / (totalSteps - 1)) * maxWidth;
        progressLine.style.width = `${progressWidth}%`;
        if (stepIndex === stepElements.length - 1) {
          statusText.textContent = 'Workflow completed successfully!';
        }
      }
    },
    complete: () => {
      statusText.textContent = 'All steps completed successfully!';
      statusText.style.color = '#10b981';
      progressLine.style.width = '100%';
    },
  };
}

/**
 * Stream tags from LangGraph (from original autotagger.js)
 */
async function streamTagsFromLangGraph(threadId, content, title, onUpdate, onComplete, onError) {
  const STREAM_URL = 'http://localhost:2024/runs/stream';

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
        workflowPath: 'raw_content',
        content,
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

    // eslint-disable-next-line no-constant-condition
    while (true) {
      // eslint-disable-next-line no-await-in-loop
      const { value, done } = await reader.read();

      if (done) {
        console.log('Stream complete');
        onComplete(lastState);
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      // eslint-disable-next-line no-restricted-syntax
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
          // eslint-disable-next-line no-continue
          continue;
        }

        if (trimmed.startsWith('event:')) {
          currentEvent = trimmed.substring(6).trim();
          currentDataLines = [];
          // eslint-disable-next-line no-continue
          continue;
        }

        if (trimmed.startsWith('data:')) {
          const dataContent = trimmed.substring(5).trim();
          if (dataContent && dataContent !== '[DONE]') {
            currentDataLines.push(dataContent);
          }
          // eslint-disable-next-line no-continue
          continue;
        }

        if (trimmed.startsWith(':')) {
          // eslint-disable-next-line no-continue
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
 * Extract tags from LangGraph response
 */
function extractTagsFromLangGraphResponse(lgData) {
  console.log('*EXTRACTING TAGS FROM LANGGRAPH RESPONSE*');
  
  const tagData = {
    experience_level: [],
    topics: [],
    tasks: [],
    tools_features: [],
    creative_fields: [],
    product: [],
    new_tags: [],
  };

  try {
    let finalSuggestions = lgData.finalTagSuggestions || lgData;

    if (finalSuggestions) {
      Object.keys(tagData).forEach((category) => {
        if (finalSuggestions[category] && Array.isArray(finalSuggestions[category])) {
          tagData[category] = finalSuggestions[category].map((tag) => {
            if (typeof tag === 'string') return tag;
            return tag.tag_name || tag.name || tag.title || String(tag);
          });
        }
      });

      if (finalSuggestions.skill_level) {
        tagData.experience_level = Array.isArray(finalSuggestions.skill_level)
          ? finalSuggestions.skill_level
          : [finalSuggestions.skill_level];
      }
    }

    return tagData;
  } catch (error) {
    console.error('Error extracting tags:', error);
    return tagData;
  }
}

/**
 * Convert extracted tag data to curation format
 */
function convertToCurationFormat(tagData, aemId, product) {
  const tags = [];
  
  Object.entries(tagData).forEach(([namespace, tagNames]) => {
    if (Array.isArray(tagNames) && tagNames.length > 0) {
      tagNames.forEach((tagName, index) => {
        tags.push({
          namespace: namespace,
          tag_id: `${namespace}_${index}_${Date.now()}`,
          tag_name: tagName,
          confidence_score: 0.85
        });
      });
    }
  });

  return {
    curationTags: tags,
    curationMeta: {
      aem_id: aemId,
      product: product,
      text: 'Content processed via V2 workflow',
      raw_autotagger_response: tagData,
      original_suggestions: tags,
      last_updated: new Date().toISOString()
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
  const documentTitle = doc.querySelector('title')?.textContent || contentId;

  console.log('*STARTING AUTOTAGGER V2 WITH THREAD CURATION*');
  console.log('Content ID:', contentId);
  console.log('Content length:', contentForLLM.length);

  // Create workflow roadmap UI
  const workflowUI = createWorkflowRoadmapUI();

  try {
    // PART 1: Stream V2 workflow with visual progress
    const streamThreadId = `autotagger-stream-${Date.now()}`;
    const processedMessageIds = new Set();

    await streamTagsFromLangGraph(
      streamThreadId,
      contentForLLM,
      documentTitle,
      (chunk) => {
        // Handle streaming updates (same as original)
        if (chunk.event === 'values' && chunk.data) {
          if (chunk.data.messages && Array.isArray(chunk.data.messages)) {
            const { messages } = chunk.data;
            messages.forEach((message) => {
              if (message.type === 'ai' && message.id && !processedMessageIds.has(message.id)) {
                processedMessageIds.add(message.id);
                const { content } = message;

                if (content.includes('Raw Content Workflow Setup Complete')) {
                  workflowUI.setStepComplete(0);
                } else if (content.includes('Theme Extraction Complete')) {
                  workflowUI.setStepInProgress(1);
                  setTimeout(() => workflowUI.setStepComplete(1), 500);
                } else if (content.includes('Product inferred from content')) {
                  workflowUI.setStepInProgress(2);
                  setTimeout(() => workflowUI.setStepComplete(2), 300);
                } else if (content.includes('Tag Candidate Retrieval Complete')) {
                  workflowUI.setStepInProgress(3);
                  setTimeout(() => workflowUI.setStepComplete(3), 400);
                } else if (content.includes('LLM Classification Complete')) {
                  workflowUI.setStepInProgress(4);
                  setTimeout(() => workflowUI.setStepComplete(4), 600);
                } else if (content.includes('success') && content.includes('tags_suggested')) {
                  workflowUI.setStepInProgress(5);
                }
              }
            });
          }
        }
      },
      async (finalState) => {
        // PART 2: When streaming completes, start thread-based curation
        console.log('*STREAM COMPLETE - STARTING CURATION*');
        workflowUI.complete();
        workflowUI.setStepComplete(5);

        if (finalState) {
          const tagData = extractTagsFromLangGraphResponse(finalState);
          console.log('Extracted tag data:', tagData);

          // Convert to curation format
          const curationData = convertToCurationFormat(tagData, contentId, extractedContent.metadata.product || 'unknown');

          console.log('Starting thread-based curation with', curationData.curationTags.length, 'tags');

          // Hide workflow UI
          workflowUI.container.style.display = 'none';

          // Create curation UI container
          const curationContainer = document.createElement('div');
          curationContainer.id = 'curation-container';
          document.body.appendChild(curationContainer);

          // Create thread for curation
          const session = new ThreadCurationSession();
          session.threadId = `curation-${Date.now()}`; // Create custom thread ID

          // Initialize UI with the tags from V2 workflow
          const ui = new TagCurationUI(curationContainer, session);
          
          // Manually set the tags and display
          ui.tags = curationData.curationTags;
          ui.meta = curationData.curationMeta;
          ui.displayCurationInterface(curationData);

        } else {
          console.warn('No final state received from workflow');
        }
      },
      (error) => {
        console.error('*STREAM ERROR*', error);
        workflowUI.container.innerHTML += `
          <div style="padding: 20px; background: #ffebee; border: 2px solid #c62828; border-radius: 8px; margin-top: 20px;">
            <h3 style="color: #c62828; margin-top: 0;">Error</h3>
            <p>${error.message}</p>
          </div>
        `;
      }
    );
  } catch (error) {
    console.error('*AUTOTAGGER ERROR*', error);
    document.body.innerHTML += `
      <div style="padding: 40px; font-family: Arial, sans-serif;">
        <div style="background: #ffebee; border: 2px solid #c62828; border-radius: 8px; padding: 20px;">
          <h2 style="color: #c62828; margin-top: 0;">AutoTagger Error</h2>
          <p><strong>Failed to initialize.</strong></p>
          <p>Error: ${error.message}</p>
        </div>
      </div>
    `;
  }
}());

