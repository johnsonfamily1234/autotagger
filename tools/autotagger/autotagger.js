// Import SDK
// eslint-disable-next-line import/no-unresolved
import DA_SDK from 'https://da.live/nx/utils/sdk.js';

function getTags(metaBlock) {
  const rows = [...metaBlock.querySelectorAll(':scope > div')];
  return rows.find((row) => {
    const [keyEl] = row.querySelectorAll('div');
    const sanitized = keyEl.textContent.trim().toLowerCase();
    return sanitized === 'tags';
  });
}

/**
 * Extract metadata from the document
 * @param {Document} doc - The parsed HTML document
 * @returns {Object} - Metadata object with key-value pairs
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
 * Extract main content text from HTML document for LLM processing
 * Uses a content-focused approach to filter out navigation, headers, footers
 * @param {Document} doc - The parsed HTML document
 * @returns {Object} - Object containing extracted text and metadata
 */
function extractContentForLLM(doc) {
  // Elements to exclude from content extraction
  const excludeSelectors = [
    'header', 'nav', 'footer', 'aside',
    '.header', '.nav', '.footer', '.sidebar',
    'script', 'style', 'noscript',
    '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
  ];

  // Primary content containers to prioritize
  const contentSelectors = [
    'main', 'article', '.content', '.main-content',
    '[role="main"]', '[role="article"]',
  ];

  // Try to find primary content container
  const contentContainer = contentSelectors
    .map((selector) => doc.querySelector(selector))
    .find((element) => element) || doc.body;

  // Clone the container to avoid modifying original
  const workingContainer = contentContainer.cloneNode(true);

  // Remove excluded elements
  excludeSelectors.forEach((selector) => {
    const elementsToRemove = workingContainer.querySelectorAll(selector);
    elementsToRemove.forEach((el) => el.remove());
  });

  // Extract text content with some structure preservation
  const extractedContent = {
    fullText: '',
    headings: [],
    paragraphs: [],
    lists: [],
    metadata: extractMetadata(doc),
  };

  // Extract headings (h1-h6)
  const headings = workingContainer.querySelectorAll('h1, h2, h3, h4, h5, h6');
  headings.forEach((heading) => {
    const text = heading.textContent.trim();
    if (text) {
      extractedContent.headings.push({
        level: heading.tagName.toLowerCase(),
        text,
      });
    }
  });

  // Extract paragraphs
  const paragraphs = workingContainer.querySelectorAll('p');
  paragraphs.forEach((p) => {
    const text = p.textContent.trim();
    if (text && text.length > 10) { // Filter out very short paragraphs
      extractedContent.paragraphs.push(text);
    }
  });

  // Extract list items
  const listItems = workingContainer.querySelectorAll('li');
  listItems.forEach((li) => {
    const text = li.textContent.trim();
    if (text) {
      extractedContent.lists.push(text);
    }
  });

  // Create full text representation optimized for LLM
  const fullTextParts = [];

  // Add metadata context
  if (Object.keys(extractedContent.metadata).length > 0) {
    fullTextParts.push('*DOCUMENT METADATA*');
    Object.entries(extractedContent.metadata).forEach(([key, value]) => {
      fullTextParts.push(`${key}: ${value}`);
    });
    fullTextParts.push('');
  }

  // Add main content
  fullTextParts.push('*MAIN CONTENT*');

  // Get clean text from the working container
  const cleanText = workingContainer.textContent
    .replace(/\s+/g, ' ') // Normalize whitespace
    .replace(/\n\s*\n/g, '\n\n') // Normalize line breaks
    .trim();

  fullTextParts.push(cleanText);

  extractedContent.fullText = fullTextParts.join('\n');

  return extractedContent;
}

/**
 * Format category names for display
 * @param {string} categoryName - The raw category name
 * @returns {string} - Formatted category name
 */
function formatCategoryName(categoryName) {
  return categoryName
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

/**
 * Create a section for a specific category of tags
 * @param {HTMLElement} container - The main container element
 * @param {string} categoryName - The name of the category
 * @param {Array} tags - Array of tag names
 */
function createCategorySection(container, categoryName, tags) {
  // Create section container
  const section = document.createElement('div');
  section.style.cssText = `
    margin-bottom: 30px;
    padding: 15px;
    border: 1px solid #ddd;
    border-radius: 8px;
    background-color: #f9f9f9;
  `;

  // Create category title
  const categoryTitle = document.createElement('h3');
  categoryTitle.textContent = formatCategoryName(categoryName);
  categoryTitle.style.cssText = `
    margin: 0 0 15px 0;
    color: #0066cc;
    text-transform: capitalize;
    font-size: 18px;
  `;
  section.appendChild(categoryTitle);

  // Create button container
  const buttonContainer = document.createElement('div');
  buttonContainer.style.cssText = `
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  `;

  // Create buttons for each tag
  tags.forEach((tag) => {
    const button = document.createElement('button');
    button.textContent = tag;
    button.style.cssText = `
      padding: 8px 16px;
      border: 1px solid #0066cc;
      border-radius: 20px;
      background-color: #ffffff;
      color: #0066cc;
      cursor: pointer;
      font-size: 14px;
      transition: all 0.3s ease;
      white-space: nowrap;
    `;

    // Add hover effects
    button.addEventListener('mouseenter', () => {
      button.style.backgroundColor = '#0066cc';
      button.style.color = '#ffffff';
    });

    button.addEventListener('mouseleave', () => {
      button.style.backgroundColor = '#ffffff';
      button.style.color = '#0066cc';
    });

    // Add click handler (you can customize this)
    button.addEventListener('click', () => {
      console.log(`Clicked tag: ${tag} (Category: ${categoryName})`);
      // You can add more functionality here, like filtering or selection
    });

    buttonContainer.appendChild(button);
  });

  section.appendChild(buttonContainer);
  container.appendChild(section);
}

/**
 * Create UI elements to display extracted tags grouped by category
 * @param {Object} tagData - The tag data from the AutoTagger API
 */
function createTagUI(tagData) {
  if (!tagData) {
    console.log('No tag data available');
    return;
  }

  // Categories to display (only those with names, not IDs)
  const categoriesToShow = ['tasks', 'tools', 'topics', 'creative_field', 'skill_level'];

  // Create main container
  const mainContainer = document.createElement('div');
  mainContainer.style.cssText = `
    padding: 20px;
    font-family: Arial, sans-serif;
    max-width: 1200px;
    margin: 0 auto;
  `;

  // Add title
  const title = document.createElement('h1');
  title.textContent = 'AutoTagger Results';
  title.style.cssText = `
    color: #333;
    border-bottom: 2px solid #0066cc;
    padding-bottom: 10px;
    margin-bottom: 20px;
  `;
  mainContainer.appendChild(title);

  // Process each category
  categoriesToShow.forEach((category) => {
    if (tagData[category] && Array.isArray(tagData[category]) && tagData[category].length > 0) {
      createCategorySection(mainContainer, category, tagData[category]);
    } else if (tagData[category] && typeof tagData[category] === 'string') {
      // Handle single values like skill_level
      createCategorySection(mainContainer, category, [tagData[category]]);
    }
  });

  // Add to document body
  document.body.appendChild(mainContainer);
}

/**
 * Extract tag suggestions from LangGraph response
 * Adapts the LangGraph V2 response format to work with the existing UI
 * @param {Object} lgData - The full LangGraph response
 * @returns {Object} - Tag data organized by category
 */
function extractTagsFromLangGraphResponse(lgData) {
  // eslint-disable-next-line no-console
  console.log('*EXTRACTING TAGS FROM LANGGRAPH RESPONSE*');
  // eslint-disable-next-line no-console
  console.log('Final state structure:', JSON.stringify(lgData, null, 2));

  const tagData = {
    experience_level: [],
    topics: [],
    tasks: [],
    tools_features: [],
    creative_fields: [],
    product: [],
  };

  try {
    // LangGraph streams can have different structures
    // Try to find finalTagSuggestions in various possible locations
    let finalSuggestions = null;

    // Option 1: Direct property (stateless run)
    if (lgData.finalTagSuggestions) {
      finalSuggestions = lgData.finalTagSuggestions;
    } else if (lgData.messages && Array.isArray(lgData.messages)) {
      // Option 2: Nested in messages array (streaming with state)
      const lastMessage = lgData.messages[lgData.messages.length - 1];
      if (lastMessage && lastMessage.content) {
        try {
          const parsed = JSON.parse(lastMessage.content);
          finalSuggestions = parsed.finalTagSuggestions || parsed;
        } catch (e) {
          // Not JSON, might be plain text
        }
      }
    } else if (lgData.state && lgData.state.finalTagSuggestions) {
      // Option 3: In a state property
      finalSuggestions = lgData.state.finalTagSuggestions;
    } else if (lgData.experience_level || lgData.topics || lgData.tasks) {
      // Option 4: The whole object might be the suggestions
      finalSuggestions = lgData;
    }

    if (!finalSuggestions) {
      // eslint-disable-next-line no-console
      console.warn('No finalTagSuggestions found in response');
      // eslint-disable-next-line no-console
      console.warn('Available keys:', Object.keys(lgData));
      return tagData;
    }

    // eslint-disable-next-line no-console
    console.log('Found finalTagSuggestions:', finalSuggestions);

    // Map each category from LangGraph format to our UI format
    Object.keys(tagData).forEach((category) => {
      if (finalSuggestions[category] && Array.isArray(finalSuggestions[category])) {
        // Extract tag names from the array of tag objects
        tagData[category] = finalSuggestions[category].map((tag) => {
          // Each tag should have a tag_name property
          if (typeof tag === 'string') return tag;
          return tag.tag_name || tag.name || tag.title || String(tag);
        });
      }
    });

    // Also handle skill_level if it exists (might be a single value)
    if (finalSuggestions.skill_level) {
      tagData.experience_level = Array.isArray(finalSuggestions.skill_level)
        ? finalSuggestions.skill_level
        : [finalSuggestions.skill_level];
    }

    // eslint-disable-next-line no-console
    console.log('Extracted tag data:', tagData);
    return tagData;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error extracting tags:', error);
    // eslint-disable-next-line no-console
    console.error('Error stack:', error.stack);
    return tagData;
  }
}

/**
 * Create a thread on the LangGraph server (OPTIONAL - currently not used)
 * The LangGraph server creates threads automatically when you make the first request
 * This function is kept for reference if you need explicit thread creation
 * @returns {Promise<string>} - The thread ID
 */
// eslint-disable-next-line no-unused-vars
async function createLangGraphThread() {
  const THREAD_CREATE_URL = 'http://localhost:2024/threads';

  try {
    const response = await fetch(THREAD_CREATE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}), // Empty object as body
    });

    if (!response.ok) {
      // Try to get error details from response
      let errorDetails = '';
      try {
        const errorData = await response.json();
        errorDetails = JSON.stringify(errorData);
      } catch (e) {
        errorDetails = await response.text();
      }
      // eslint-disable-next-line no-console
      console.error('Thread creation failed with details:', errorDetails);
      throw new Error(`Failed to create thread: ${response.status} - ${errorDetails}`);
    }

    const data = await response.json();
    // eslint-disable-next-line no-console
    console.log('Created thread:', data.thread_id);
    return data.thread_id;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error creating thread:', error);
    throw error;
  }
}

/**
 * Stream tags from LangGraph server with real-time updates
 * @param {string} threadId - The thread ID to use
 * @param {string} content - The content to process
 * @param {string} title - The document title
 * @param {Function} onUpdate - Callback for each streaming update
 * @param {Function} onComplete - Callback when streaming completes
 * @param {Function} onError - Callback for errors
 */
async function streamTagsFromLangGraph(threadId, content, title, onUpdate, onComplete, onError) {
  const STREAM_URL = 'http://localhost:2024/runs/stream';

  const requestBody = {
    assistant_id: 'agent',
    thread_id: threadId,
    input: {
      messages: [
        {
          role: 'user',
          content: 'Process this content for tagging',
        },
      ],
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
    // eslint-disable-next-line no-console
    console.log('Starting stream with thread:', threadId);

    const response = await fetch(STREAM_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      throw new Error(`Stream request failed: ${response.status} ${response.statusText}`);
    }

    // Get the readable stream
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let lastState = null;
    let currentEvent = null;
    let currentDataLines = [];

    // Read the stream
    // eslint-disable-next-line no-constant-condition
    while (true) {
      // eslint-disable-next-line no-await-in-loop
      const { value, done } = await reader.read();

      if (done) {
        // eslint-disable-next-line no-console
        console.log('Stream complete');
        onComplete(lastState);
        break;
      }

      // Decode the chunk
      buffer += decoder.decode(value, { stream: true });

      // LangGraph sends SSE format with multi-line JSON
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // Keep incomplete line in buffer

      // eslint-disable-next-line no-restricted-syntax
      for (const line of lines) {
        const trimmed = line.trim();

        // Skip empty lines
        if (!trimmed) {
          // Empty line signals end of an SSE event
          if (currentEvent && currentDataLines.length > 0) {
            // Combine all data lines into one JSON string
            const jsonString = currentDataLines.join('\n');

            try {
              const data = JSON.parse(jsonString);

              // eslint-disable-next-line no-console
              console.log(`Parsed ${currentEvent} event:`, data);

              // Update callback with the chunk
              onUpdate({ event: currentEvent, data });

              // Keep track of the last state for final processing
              if (data && typeof data === 'object') {
                lastState = data;
              }
            } catch (parseError) {
              // eslint-disable-next-line no-console
              console.error(`Parse error for ${currentEvent}:`, parseError.message);
            }

            // Reset for next event
            currentEvent = null;
            currentDataLines = [];
          }
          // eslint-disable-next-line no-continue
          continue;
        }

        // Check for event line
        if (trimmed.startsWith('event:')) {
          currentEvent = trimmed.substring(6).trim();
          currentDataLines = [];
          // eslint-disable-next-line no-continue
          continue;
        }

        // Check for data line
        if (trimmed.startsWith('data:')) {
          const dataContent = trimmed.substring(5).trim();
          if (dataContent && dataContent !== '[DONE]') {
            currentDataLines.push(dataContent);
          }
          // eslint-disable-next-line no-continue
          continue;
        }

        // Skip SSE comments
        if (trimmed.startsWith(':')) {
          // eslint-disable-next-line no-continue
          continue;
        }
      }
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Stream error:', error);
    onError(error);
  }
}

/**
 * Create a progress UI for streaming updates
 * @returns {Object} - UI elements and update functions
 */
function createStreamingUI() {
  // Create main progress container
  const progressContainer = document.createElement('div');
  progressContainer.style.cssText = `
    padding: 20px;
    font-family: Arial, sans-serif;
    max-width: 1200px;
    margin: 20px auto;
    border: 2px solid #0066cc;
    border-radius: 8px;
    background-color: #f0f7ff;
  `;

  // Create title
  const title = document.createElement('h2');
  title.textContent = 'Processing Content with LangGraph (Streaming)';
  title.style.cssText = `
    color: #0066cc;
    margin-top: 0;
    margin-bottom: 15px;
  `;
  progressContainer.appendChild(title);

  // Create progress text
  const progressText = document.createElement('p');
  progressText.textContent = 'Initializing...';
  progressText.style.cssText = `
    font-size: 16px;
    margin-bottom: 15px;
    color: #333;
  `;
  progressContainer.appendChild(progressText);

  // Create progress bar container
  const progressBarContainer = document.createElement('div');
  progressBarContainer.style.cssText = `
    width: 100%;
    height: 20px;
    background-color: #ddd;
    border-radius: 10px;
    overflow: hidden;
    margin-bottom: 15px;
  `;

  const progressBar = document.createElement('div');
  progressBar.style.cssText = `
    width: 0%;
    height: 100%;
    background-color: #0066cc;
    transition: width 0.3s ease;
  `;
  progressBarContainer.appendChild(progressBar);
  progressContainer.appendChild(progressBarContainer);

  // Create updates list
  const updatesList = document.createElement('ul');
  updatesList.style.cssText = `
    list-style: none;
    padding: 0;
    margin: 0;
    max-height: 200px;
    overflow-y: auto;
  `;
  progressContainer.appendChild(updatesList);

  // Add to document
  document.body.appendChild(progressContainer);

  // Return UI update functions
  return {
    container: progressContainer,
    updateProgress: (percent, text) => {
      progressBar.style.width = `${percent}%`;
      progressText.textContent = text;
    },
    addUpdate: (message, type = 'info') => {
      const li = document.createElement('li');
      let bgColor = '#e3f2fd';
      let textColor = '#01579b';
      if (type === 'success') {
        bgColor = '#d4edda';
        textColor = '#155724';
      } else if (type === 'error') {
        bgColor = '#f8d7da';
        textColor = '#721c24';
      }
      li.style.cssText = `
        padding: 8px;
        margin-bottom: 5px;
        border-radius: 4px;
        background-color: ${bgColor};
        color: ${textColor};
      `;
      li.textContent = `${new Date().toLocaleTimeString()}: ${message}`;
      updatesList.appendChild(li);
      updatesList.scrollTop = updatesList.scrollHeight;
    },
    complete: () => {
      progressBar.style.width = '100%';
      progressBar.style.backgroundColor = '#28a745';
      progressText.textContent = 'Processing complete!';
      title.textContent = 'Processing Complete';
    },
    error: (errorMsg) => {
      progressBar.style.backgroundColor = '#dc3545';
      progressText.textContent = `Error: ${errorMsg}`;
      title.textContent = 'Processing Failed';
    },
  };
}

(async function init() {
  // eslint-disable-next-line no-unused-vars
  const { context, token, actions } = await DA_SDK;
  console.log('DA Context:', context);

  const { org, repo, path } = context;

  const pagePath = `https://admin.da.live/source/${org}/${repo}/${path}.html`;

  const opts = { headers: { Authorization: `Bearer ${token}` } };

  const page = await fetch(pagePath, opts);
  const pageData = await page.text();

  const parser = new DOMParser();
  const doc = parser.parseFromString(pageData, 'text/html');
  console.log('Parsed document:', doc);

  // Extract content for LLM processing
  const extractedContent = extractContentForLLM(doc);

  // Store as const for further use
  const contentForLLM = extractedContent.fullText;

  // eslint-disable-next-line no-console
  console.log('*EXTRACTED CONTENT FOR LLM*');
  // eslint-disable-next-line no-console
  console.log('Full text length:', contentForLLM.length);
  // eslint-disable-next-line no-console
  console.log('Content preview (first 500 chars):', `${contentForLLM.substring(0, 500)}...`);

  // eslint-disable-next-line no-console
  console.log('\n*CONTENT BREAKDOWN*');
  // eslint-disable-next-line no-console
  console.log('Metadata:', extractedContent.metadata);
  // eslint-disable-next-line no-console
  console.log('Headings found:', extractedContent.headings.length);
  // eslint-disable-next-line no-console
  console.log('Paragraphs found:', extractedContent.paragraphs.length);
  // eslint-disable-next-line no-console
  console.log('List items found:', extractedContent.lists.length);

  // eslint-disable-next-line no-console
  console.log('\n*HEADINGS*');
  extractedContent.headings.forEach((heading, index) => {
    // eslint-disable-next-line no-console
    console.log(`${index + 1}. [${heading.level.toUpperCase()}] ${heading.text}`);
  });

  // eslint-disable-next-line no-console
  console.log('\n*SAMPLE PARAGRAPHS*');
  extractedContent.paragraphs.slice(0, 3).forEach((paragraph, index) => {
    // eslint-disable-next-line no-console
    console.log(`${index + 1}. ${paragraph.substring(0, 100)}...`);
  });

  // eslint-disable-next-line no-console
  console.log('\n*FULL CONTENT FOR LLM*');
  // eslint-disable-next-line no-console
  console.log(contentForLLM);

  // LangGraph V2 AutoTagger Implementation (STREAMING)

  // eslint-disable-next-line no-console
  console.log('*CALLING LANGGRAPH V2 AUTOTAGGER (STREAMING)*');
  // eslint-disable-next-line no-console
  console.log('Content length:', contentForLLM.length);
  // eslint-disable-next-line no-console
  console.log('Content ID:', `${org}/${repo}/${path}`);

  const documentTitle = doc.querySelector('title')?.textContent || `${org}/${repo}/${path}`;

  // Create streaming UI
  const streamUI = createStreamingUI();

  try {
    // Step 1: Generate or create a thread
    streamUI.updateProgress(10, 'Initializing stream...');
    streamUI.addUpdate('Setting up streaming connection');

    // Option 1: Generate a unique thread ID (simpler, no API call needed)
    // The LangGraph server will create the thread automatically when we stream
    const threadId = `autotagger-${org}-${repo}-${Date.now()}`;

    // Option 2: Uncomment to create thread via API (if server requires pre-creation)
    // const threadId = await createLangGraphThread();

    streamUI.updateProgress(20, 'Starting stream...');
    streamUI.addUpdate(`Using thread: ${threadId}`, 'success');

    // Track progress through workflow steps
    const workflowSteps = {
      themeExtraction: false,
      productInference: false,
      tagRetrieval: false,
      classification: false,
      validation: false,
    };

    let progressPercent = 20;

    // Step 2: Stream the tagging process
    await streamTagsFromLangGraph(
      threadId,
      contentForLLM,
      documentTitle,
      // onUpdate callback - called for each streaming chunk
      (chunk) => {
        // Check what kind of update this is
        if (chunk.event === 'metadata') {
          streamUI.addUpdate('Stream initialized', 'info');
        } else if (chunk.event === 'values' && chunk.data) {
          // Extract and display messages from the state
          if (chunk.data.messages && Array.isArray(chunk.data.messages)) {
            const { messages } = chunk.data;
            const lastMessage = messages[messages.length - 1];

            // Display the latest AI message if it's new
            if (lastMessage && lastMessage.type === 'ai' && lastMessage.content) {
              const { content } = lastMessage;

              // Parse the message to extract key information
              if (content.includes('Theme Extraction Complete')) {
                if (!workflowSteps.themeExtraction) {
                  workflowSteps.themeExtraction = true;
                  progressPercent = 40;
                  streamUI.updateProgress(progressPercent, 'Theme extraction complete');
                  streamUI.addUpdate('Theme extraction complete', 'success');

                  // Extract theme count if available
                  const themeMatch = content.match(/(\d+) themes? extracted/i);
                  if (themeMatch) {
                    streamUI.addUpdate(`Found ${themeMatch[1]} themes`, 'info');
                  }
                }
              } else if (content.includes('Product inference')) {
                if (!workflowSteps.productInference) {
                  workflowSteps.productInference = true;
                  progressPercent = 55;
                  streamUI.updateProgress(progressPercent, 'Product inference complete');
                  if (content.includes('No matching products')) {
                    streamUI.addUpdate('No product match found', 'warning');
                  } else {
                    streamUI.addUpdate('Product inferred', 'success');
                  }
                }
              } else if (content.includes('Tag Candidate Retrieval Complete')) {
                if (!workflowSteps.tagRetrieval) {
                  workflowSteps.tagRetrieval = true;
                  progressPercent = 70;
                  streamUI.updateProgress(progressPercent, 'Tag retrieval complete');
                  streamUI.addUpdate('Tag candidates retrieved', 'success');

                  // Extract candidate count if available
                  const candidateMatch = content.match(/(\d+) total candidates/i);
                  if (candidateMatch) {
                    streamUI.addUpdate(`Found ${candidateMatch[1]} candidates`, 'info');
                  }
                }
              } else if (content.includes('LLM Classification Complete')) {
                if (!workflowSteps.classification) {
                  workflowSteps.classification = true;
                  progressPercent = 85;
                  streamUI.updateProgress(progressPercent, 'Classification complete');
                  streamUI.addUpdate('LLM classification complete', 'success');

                  // Extract suggestion count if available
                  const suggestionMatch = content.match(/(\d+) total suggestions/i);
                  if (suggestionMatch) {
                    streamUI.addUpdate(`Generated ${suggestionMatch[1]} tag suggestions`, 'info');
                  }
                }
              } else if (content.includes('Validation Complete') || content.includes('validation')) {
                if (!workflowSteps.validation) {
                  workflowSteps.validation = true;
                  progressPercent = 95;
                  streamUI.updateProgress(progressPercent, 'Validation complete');
                  streamUI.addUpdate('Tag validation complete', 'success');
                }
              } else if (content.includes('Raw Content Workflow Setup')) {
                streamUI.addUpdate('Workflow initialized', 'info');
              }

              // Show a preview of the message (first 100 chars)
              const preview = content.substring(0, 100).replace(/\n/g, ' ');
              if (preview && !content.includes('Process this content')) {
                streamUI.addUpdate(preview, 'info');
              }
            }
          }

          // Also check for specific state properties to update progress
          if (chunk.data.themeExtractionResult && !workflowSteps.themeExtraction) {
            workflowSteps.themeExtraction = true;
            progressPercent = 40;
            streamUI.updateProgress(progressPercent, 'Themes extracted');
          }
          if (chunk.data.tagCandidatesResult && !workflowSteps.tagRetrieval) {
            workflowSteps.tagRetrieval = true;
            progressPercent = 70;
            streamUI.updateProgress(progressPercent, 'Candidates retrieved');
          }
          if (chunk.data.classificationResult && !workflowSteps.classification) {
            workflowSteps.classification = true;
            progressPercent = 85;
            streamUI.updateProgress(progressPercent, 'Tags classified');
          }
        } else if (chunk.event === 'updates' && chunk.data) {
          // Node updates during workflow
          const nodeNames = Object.keys(chunk.data);
          nodeNames.forEach((nodeName) => {
            streamUI.addUpdate(`Processing node: ${nodeName}`, 'info');
          });
        }
      },
      // onComplete callback - called when stream finishes
      (finalState) => {
        // eslint-disable-next-line no-console
        console.log('*STREAM COMPLETE*');
        // eslint-disable-next-line no-console
        console.log('Final state:', finalState);

        streamUI.complete();
        streamUI.addUpdate('Stream completed successfully', 'success');

        // Extract and display tags from final state
        if (finalState) {
          const tagData = extractTagsFromLangGraphResponse(finalState);

          // eslint-disable-next-line no-console
          console.log('*EXTRACTED TAG DATA*');
          // eslint-disable-next-line no-console
          console.log('Tag data:', tagData);

          // Create UI elements to display the extracted tags
          createTagUI(tagData);

          // Remove progress UI after a delay
          setTimeout(() => {
            streamUI.container.remove();
          }, 3000);
        } else {
          streamUI.addUpdate('Warning: No final state received', 'error');
        }
      },
      // onError callback - called if stream fails
      (error) => {
        // eslint-disable-next-line no-console
        console.error('*STREAM ERROR*');
        // eslint-disable-next-line no-console
        console.error('Error:', error);

        streamUI.error(error.message);
        streamUI.addUpdate(`Error: ${error.message}`, 'error');
      },
    );
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('*LANGGRAPH ERROR*');
    // eslint-disable-next-line no-console
    console.error('Error:', error);

    streamUI.error(error.message);
    streamUI.addUpdate(`Failed to initialize: ${error.message}`, 'error');

    // Show error in main UI
    const errorContainer = document.createElement('div');
    errorContainer.style.cssText = `
      padding: 20px;
      background-color: #ffebee;
      border: 2px solid #c62828;
      border-radius: 8px;
      margin: 20px;
      font-family: Arial, sans-serif;
    `;
    errorContainer.innerHTML = `
      <h2 style="color: #c62828; margin-top: 0;">AutoTagger Error</h2>
      <p><strong>Failed to connect to LangGraph server.</strong></p>
      <p>Make sure the server is running at http://localhost:2024</p>
      <p>Error: ${error.message}</p>
    `;
    document.body.appendChild(errorContainer);
  }

  const metaBlock = doc.querySelector('.metadata');

  const tagsRow = getTags(metaBlock);

  const tagsValel = tagsRow.querySelectorAll('p')[1];

  tagsValel.textContent = 'Photoshop, Education, Generate stuff';

  const body = new FormData();

  const html = doc.body.outerHTML;
  const data = new Blob([html], { type: 'text/html' });
  body.append('data', data);

  const postOpts = { ...opts, body, method: 'POST' };

  fetch(pagePath, postOpts);
}());
