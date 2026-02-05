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

  // Categories to display in the specified order
  const categoriesToShow = ['product', 'creative_fields', 'topics', 'tasks', 'tools_features', 'experience_level', 'new_tags'];

  // Debug: Log the tagData structure
  // eslint-disable-next-line no-console
  console.log('*TAG UI CREATION*');
  // eslint-disable-next-line no-console
  console.log('Available categories in tagData:', Object.keys(tagData));
  // eslint-disable-next-line no-console
  console.log('Categories to show:', categoriesToShow);
  // eslint-disable-next-line no-console
  console.log('Full tagData:', tagData);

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
    // eslint-disable-next-line no-console
    console.log(`Processing category: ${category}, data:`, tagData[category]);

    if (tagData[category] && Array.isArray(tagData[category]) && tagData[category].length > 0) {
      // eslint-disable-next-line no-console
      console.log(`Creating section for ${category} with ${tagData[category].length} tags`);
      createCategorySection(mainContainer, category, tagData[category]);
    } else if (tagData[category] && typeof tagData[category] === 'string') {
      // Handle single values like skill_level
      // eslint-disable-next-line no-console
      console.log(`Creating section for ${category} with single value:`, tagData[category]);
      createCategorySection(mainContainer, category, [tagData[category]]);
    } else {
      // eslint-disable-next-line no-console
      console.log(`Skipping ${category} - no data or empty array`);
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
    new_tags: [],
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
        // eslint-disable-next-line no-console
        console.log(`Mapped ${category}:`, tagData[category]);
      } else {
        // eslint-disable-next-line no-console
        console.log(`No data for ${category} or not an array:`, finalSuggestions[category]);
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
        v2ResultsParam: 'curate', // CHANGE 2: Enable curation after workflow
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
 * Create SVG icon for workflow steps
 * @param {string} type - The type of icon (setup, themes, product, tags, classify, validate)
 * @returns {string} - SVG markup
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
      <path d="M12 3c0 1.5-1 3-3 3s-3-1.5-3-3 1-3 3-3 3 1.5 3 3"/>
      <path d="M12 21c0-1.5 1-3 3-3s3 1.5 3 3-1 3-3 3-3-1.5-3-3"/>
    </svg>`,
  };
  return iconMap[type] || iconMap.setup;
}

/**
 * Create a workflow roadmap UI for streaming updates
 * @returns {Object} - UI elements and update functions
 */
function createWorkflowRoadmapUI() {
  // Define the workflow steps based on the message analysis
  const workflowSteps = [
    { id: 'setup', label: 'Setup', description: 'Workflow Setup' },
    { id: 'themes', label: 'Extract', description: 'Theme Extraction' },
    { id: 'product', label: 'Infer', description: 'Product Inference' },
    { id: 'tags', label: 'Retrieve', description: 'Tag Retrieval' },
    { id: 'classify', label: 'Classify', description: 'LLM Classification' },
    { id: 'validate', label: 'Validate', description: 'Final Validation' },
  ];

  // Create main container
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

  // Create title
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

  // Create roadmap container
  const roadmapContainer = document.createElement('div');
  roadmapContainer.style.cssText = `
    display: flex;
    justify-content: space-between;
    align-items: center;
    position: relative;
    margin-bottom: 30px;
    padding: 0 20px;
  `;

  // Create connecting line (connects centers of first and last icons)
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

  // Create progress line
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

  // Create step elements
  workflowSteps.forEach((step) => {
    const stepElement = document.createElement('div');
    stepElement.style.cssText = `
      display: flex;
      flex-direction: column;
      align-items: center;
      z-index: 3;
      position: relative;
    `;

    // Create icon container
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

    // Add icon
    const icon = document.createElement('div');
    icon.innerHTML = createWorkflowIcon(step.id);
    icon.style.cssText = `
      width: 24px;
      height: 24px;
      color: #64748b;
      transition: color 0.3s ease;
    `;
    iconContainer.appendChild(icon);

    // Create status indicator (initially hidden)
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

    // Create label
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

    // Create description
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

    stepElements.push({
      element: stepElement,
      iconContainer,
      icon,
      statusIndicator,
      label,
      description,
      step,
    });
  });

  container.appendChild(roadmapContainer);

  // Create status text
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

  // Create message log (collapsible)
  const logContainer = document.createElement('div');
  logContainer.style.cssText = `
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    overflow: hidden;
  `;

  const logHeader = document.createElement('div');
  logHeader.style.cssText = `
    padding: 12px 16px;
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: between;
    font-size: 14px;
    font-weight: 500;
    color: #475569;
  `;
  logHeader.textContent = 'Processing Log';

  const logContent = document.createElement('div');
  logContent.style.cssText = `
    max-height: 200px;
    overflow-y: auto;
    display: none;
  `;

  const messageList = document.createElement('ul');
  messageList.style.cssText = `
    list-style: none;
    padding: 0;
    margin: 0;
  `;
  logContent.appendChild(messageList);

  // Toggle log visibility
  logHeader.addEventListener('click', () => {
    const isVisible = logContent.style.display !== 'none';
    logContent.style.display = isVisible ? 'none' : 'block';
    logHeader.textContent = `Processing Log ${isVisible ? '▼' : '▲'}`;
  });

  logContainer.appendChild(logHeader);
  logContainer.appendChild(logContent);
  container.appendChild(logContainer);

  // Add to document
  document.body.appendChild(container);

  let completedSteps = 0;

  // Return API
  return {
    container,

    setStepInProgress: (stepIndex) => {
      if (stepIndex >= 0 && stepIndex < stepElements.length) {
        const {
          iconContainer, icon, statusIndicator, label,
        } = stepElements[stepIndex];

        // Style as in progress
        iconContainer.style.background = '#dbeafe';
        iconContainer.style.borderColor = '#3b82f6';
        icon.style.color = '#3b82f6';
        label.style.color = '#3b82f6';

        // Show spinner
        statusIndicator.innerHTML = `
          <div style="width: 16px; height: 16px; border: 2px solid #3b82f6; border-top: 2px solid transparent; border-radius: 50%; animation: spin 1s linear infinite;"></div>
          <style>
            @keyframes spin {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
          </style>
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
        const {
          iconContainer, icon, statusIndicator, label,
        } = stepElements[stepIndex];

        // Style as complete
        iconContainer.style.background = '#d1fae5';
        iconContainer.style.borderColor = '#10b981';
        icon.style.color = '#10b981';
        label.style.color = '#10b981';

        // Show checkmark
        statusIndicator.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3">
            <polyline points="20,6 9,17 4,12"/>
          </svg>
        `;
        statusIndicator.style.background = '#10b981';
        statusIndicator.style.opacity = '1';
        statusIndicator.style.transform = 'scale(1)';

        // Update progress line - progress between icon centers
        // Calculate progress as percentage between first and last icon centers
        const totalSteps = stepElements.length;
        const maxWidth = 100 - (200 / 12); // Account for margins
        const progressWidth = stepIndex === 0 ? 0 : (stepIndex / (totalSteps - 1)) * maxWidth;
        progressLine.style.width = `${progressWidth}%`;

        if (stepIndex === stepElements.length - 1) {
          statusText.textContent = 'Workflow completed successfully!';
        }
      }
    },

    setStepError: (stepIndex, errorMessage) => {
      if (stepIndex >= 0 && stepIndex < stepElements.length) {
        const {
          iconContainer, icon, statusIndicator, label,
        } = stepElements[stepIndex];

        // Style as error
        iconContainer.style.background = '#fee2e2';
        iconContainer.style.borderColor = '#ef4444';
        icon.style.color = '#ef4444';
        label.style.color = '#ef4444';

        // Show error icon
        statusIndicator.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3">
            <line x1="18" y1="6" x2="6" y2="18"/>
            <line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        `;
        statusIndicator.style.background = '#ef4444';
        statusIndicator.style.opacity = '1';
        statusIndicator.style.transform = 'scale(1)';

        statusText.textContent = `Error: ${errorMessage}`;
      }
    },

    addLogMessage: (message, type = 'info') => {
      const li = document.createElement('li');
      let bgColor = '#f8fafc';
      let textColor = '#475569';
      let borderColor = '#e2e8f0';

      if (type === 'success') {
        bgColor = '#f0fdf4';
        textColor = '#166534';
        borderColor = '#bbf7d0';
      } else if (type === 'error') {
        bgColor = '#fef2f2';
        textColor = '#dc2626';
        borderColor = '#fecaca';
      } else if (type === 'warning') {
        bgColor = '#fffbeb';
        textColor = '#d97706';
        borderColor = '#fed7aa';
      }

      li.style.cssText = `
        padding: 12px 16px;
        border-left: 3px solid ${borderColor};
        background: ${bgColor};
        color: ${textColor};
        font-size: 14px;
        line-height: 1.4;
      `;

      const timestamp = new Date().toLocaleTimeString();
      li.innerHTML = `<span style="opacity: 0.6; font-size: 12px;">${timestamp}</span> ${message}`;

      messageList.appendChild(li);
      logContent.scrollTop = logContent.scrollHeight;
    },

    updateStatus: (text) => {
      statusText.textContent = text;
    },

    complete: () => {
      statusText.textContent = 'All steps completed successfully!';
      statusText.style.color = '#10b981';
      progressLine.style.width = '100%';
    },

    error: (errorMsg) => {
      statusText.textContent = `Workflow failed: ${errorMsg}`;
      statusText.style.color = '#ef4444';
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

  // Create workflow roadmap UI
  const workflowUI = createWorkflowRoadmapUI();

  try {
    // Step 1: Create a real thread
    workflowUI.updateStatus('Creating thread...');
    workflowUI.addLogMessage('Creating thread for workflow');

    // CHANGE 1: Create real thread via API
    const threadId = await createLangGraphThread();

    workflowUI.addLogMessage(`Thread created: ${threadId}`, 'success');

    // Track which messages we've seen to avoid duplicate processing
    const processedMessageIds = new Set();

    // Step 2: Stream the tagging process
    await streamTagsFromLangGraph(
      threadId,
      contentForLLM,
      documentTitle,
      // onUpdate callback - called for each streaming chunk
      (chunk) => {
        // NEW: Check for curation interrupt
        if (chunk.event === 'values' && chunk.data && chunk.data.__interrupt__) {
          console.log('⏸️  CURATION INTERRUPT DETECTED!', chunk.data.__interrupt__);
          // TODO: Handle curation interrupt
          return;
        }
        
        // Check what kind of update this is
        if (chunk.event === 'metadata') {
          workflowUI.addLogMessage('Stream initialized', 'info');
        } else if (chunk.event === 'values' && chunk.data) {
          // Extract and display messages from the state
          if (chunk.data.messages && Array.isArray(chunk.data.messages)) {
            const { messages } = chunk.data;

            // Process each message we haven't seen before
            messages.forEach((message) => {
              if (message.type === 'ai' && message.id && !processedMessageIds.has(message.id)) {
                processedMessageIds.add(message.id);

                const { content } = message;

                // Map messages to workflow steps based on content analysis
                if (content.includes('Raw Content Workflow Setup Complete')) {
                  workflowUI.setStepComplete(0); // Setup
                  workflowUI.addLogMessage('Workflow setup completed', 'success');
                } else if (content.includes('Theme Extraction Complete')) {
                  workflowUI.setStepInProgress(1); // Start themes
                  setTimeout(() => {
                    workflowUI.setStepComplete(1); // Complete themes
                    workflowUI.addLogMessage('Theme extraction completed', 'success');

                    // Extract theme count if available
                    const themeMatch = content.match(/Themes Extracted: (\\d+)/);
                    if (themeMatch) {
                      workflowUI.addLogMessage(`Extracted ${themeMatch[1]} themes`, 'info');
                    }
                  }, 500);
                } else if (content.includes('Product inferred from content')) {
                  workflowUI.setStepInProgress(2); // Start product inference
                  setTimeout(() => {
                    workflowUI.setStepComplete(2); // Complete product inference

                    // Extract product name and confidence if available
                    const productMatch = content.match(/Product inferred from content: \*\*(.*?)\*\*/);
                    const confidenceMatch = content.match(/Confidence: ([\d.]+)%/);

                    if (productMatch && confidenceMatch) {
                      workflowUI.addLogMessage(`Product inferred: ${productMatch[1]} (${confidenceMatch[1]}% confidence)`, 'success');
                    } else {
                      workflowUI.addLogMessage('Product inference completed', 'success');
                    }
                  }, 300);
                } else if (content.includes('Product inference') && content.includes('No matching products')) {
                  // Handle the old failure case if it still occurs
                  workflowUI.setStepInProgress(2); // Start product inference
                  setTimeout(() => {
                    workflowUI.setStepComplete(2); // Complete product inference anyway
                    workflowUI.addLogMessage('No product match found (threshold not met)', 'warning');
                  }, 300);
                } else if (content.includes('Tag Candidate Retrieval Complete')) {
                  workflowUI.setStepInProgress(3); // Start tag retrieval
                  setTimeout(() => {
                    workflowUI.setStepComplete(3); // Complete tag retrieval
                    workflowUI.addLogMessage('Tag candidates retrieved', 'success');

                    // Extract candidate count if available
                    const candidateMatch = content.match(/Total Candidates: (\\d+)/);
                    if (candidateMatch) {
                      workflowUI.addLogMessage(`Found ${candidateMatch[1]} tag candidates`, 'info');
                    }
                  }, 400);
                } else if (content.includes('LLM Classification Complete')) {
                  workflowUI.setStepInProgress(4); // Start classification
                  setTimeout(() => {
                    workflowUI.setStepComplete(4); // Complete classification
                    workflowUI.addLogMessage('LLM classification completed', 'success');

                    // Extract tag count if available
                    const tagMatch = content.match(/Total Tags Selected: (\\d+)/);
                    if (tagMatch) {
                      workflowUI.addLogMessage(`Selected ${tagMatch[1]} tags`, 'info');
                    }
                  }, 600);
                } else if (content.includes('success') && content.includes('tags_suggested')) {
                  // Final JSON result - start validation (we'll complete it in onComplete)
                  workflowUI.setStepInProgress(5); // Start validation
                  workflowUI.addLogMessage('Processing final results...', 'info');
                }

                // Show a preview of the message content in the log
                const preview = content.substring(0, 120).replace(/\n/g, ' ').trim();
                if (preview && !content.includes('Process this content')) {
                  workflowUI.addLogMessage(preview, 'info');
                }
              }
            });
          }
        } else if (chunk.event === 'updates' && chunk.data) {
          // Node updates during workflow
          const nodeNames = Object.keys(chunk.data);
          nodeNames.forEach((nodeName) => {
            workflowUI.addLogMessage(`Processing node: ${nodeName}`, 'info');
          });
        }
      },
      // onComplete callback - called when stream finishes
      (finalState) => {
        // eslint-disable-next-line no-console
        console.log('*STREAM COMPLETE*');
        // eslint-disable-next-line no-console
        console.log('Final state:', finalState);

        workflowUI.complete();
        workflowUI.addLogMessage('Stream completed successfully', 'success');

        // Mark validation step as complete since we got results
        workflowUI.setStepComplete(5);

        // Extract and display tags from final state
        if (finalState) {
          const tagData = extractTagsFromLangGraphResponse(finalState);

          // eslint-disable-next-line no-console
          console.log('*EXTRACTED TAG DATA*');
          // eslint-disable-next-line no-console
          console.log('Tag data:', tagData);

          // Create UI elements to display the extracted tags
          createTagUI(tagData);

          // Keep workflow UI visible for user to see completion
          workflowUI.addLogMessage('Tag extraction complete - results displayed below', 'success');
        } else {
          workflowUI.addLogMessage('Warning: No final state received', 'error');
        }
      },
      // onError callback - called if stream fails
      (error) => {
        // eslint-disable-next-line no-console
        console.error('*STREAM ERROR*');
        // eslint-disable-next-line no-console
        console.error('Error:', error);

        workflowUI.error(error.message);
        workflowUI.addLogMessage(`Error: ${error.message}`, 'error');
      },
    );
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('*LANGGRAPH ERROR*');
    // eslint-disable-next-line no-console
    console.error('Error:', error);

    workflowUI.error(error.message);
    workflowUI.addLogMessage(`Failed to initialize: ${error.message}`, 'error');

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
