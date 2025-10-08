/**
 * Example: Streaming Implementation for AutoTagger with LangGraph
 * 
 * This file demonstrates how to implement streaming for real-time feedback
 * from the LangGraph server. This is NOT currently used in the main autotagger.js
 * but is provided as a reference for future enhancement.
 */

/**
 * Stream tags from LangGraph server with real-time updates
 * @param {string} content - The content to process
 * @param {string} title - The document title
 * @param {Function} onChunk - Callback for each streaming chunk
 * @param {Function} onComplete - Callback when stream completes
 * @param {Function} onError - Callback for errors
 */
async function streamTagsFromLangGraph(content, title, onChunk, onComplete, onError) {
  const LANGGRAPH_STREAM_URL = 'http://localhost:2024/runs/stream';

  const requestBody = {
    assistant_id: 'agent',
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
        thread_id: `autotagger-stream-${Date.now()}`,
        workflowPath: 'raw_content',
        content,
        title,
        responseFormat: 'json',
      },
    },
    streamMode: ['updates', 'debug'],
  };

  try {
    const response = await fetch(LANGGRAPH_STREAM_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      throw new Error(`Stream request failed: ${response.status}`);
    }

    // Get the readable stream
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    // Read the stream
    while (true) {
      const { value, done } = await reader.read();

      if (done) {
        // Stream complete
        onComplete();
        break;
      }

      // Decode the chunk
      buffer += decoder.decode(value, { stream: true });

      // Process complete JSON objects (newline-delimited JSON)
      const lines = buffer.split('\n');
      buffer = lines.pop(); // Keep incomplete line in buffer

      for (const line of lines) {
        if (line.trim()) {
          try {
            const chunk = JSON.parse(line);
            onChunk(chunk);
          } catch (e) {
            // eslint-disable-next-line no-console
            console.warn('Failed to parse streaming chunk:', e);
          }
        }
      }
    }
  } catch (error) {
    onError(error);
  }
}

/**
 * Example usage with UI updates
 */
function exampleStreamingUsage() {
  const content = 'Your document content here...';
  const title = 'Document Title';

  // Create a progress indicator
  const progressDiv = document.createElement('div');
  progressDiv.innerHTML = '<p>Processing...</p><ul id="stream-updates"></ul>';
  document.body.appendChild(progressDiv);

  const updatesList = document.getElementById('stream-updates');

  // Stream with callbacks
  streamTagsFromLangGraph(
    content,
    title,
    // On each chunk
    (chunk) => {
      // eslint-disable-next-line no-console
      console.log('Received chunk:', chunk);

      // Update UI with progress
      const li = document.createElement('li');

      // Check for different types of updates
      if (chunk.event === 'updates') {
        // Node updates during workflow
        const nodeName = Object.keys(chunk.data || {})[0];
        li.textContent = `Processing: ${nodeName}`;
      } else if (chunk.data && chunk.data.__interrupt__) {
        // Interrupt detected
        li.textContent = 'Waiting for user input...';
      } else {
        li.textContent = 'Processing...';
      }

      updatesList.appendChild(li);
    },
    // On complete
    () => {
      // eslint-disable-next-line no-console
      console.log('Stream complete!');
      progressDiv.innerHTML = '<p>✅ Processing complete!</p>';
    },
    // On error
    (error) => {
      // eslint-disable-next-line no-console
      console.error('Stream error:', error);
      progressDiv.innerHTML = `<p>❌ Error: ${error.message}</p>`;
    }
  );
}

/**
 * Alternative: Using Server-Sent Events (SSE) format
 * Some servers prefer SSE for streaming
 */
async function streamWithSSE(content, title, onMessage, onError) {
  const SSE_URL = 'http://localhost:2024/runs/stream-sse';

  try {
    // Note: EventSource doesn't support POST, so you might need to use a different approach
    // or configure your server to accept GET with query params

    const url = new URL(SSE_URL);
    url.searchParams.append('content', content);
    url.searchParams.append('title', title);

    const eventSource = new EventSource(url.toString());

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        onMessage(data);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('Failed to parse SSE message:', e);
      }
    };

    eventSource.onerror = (error) => {
      // eslint-disable-next-line no-console
      console.error('SSE error:', error);
      eventSource.close();
      onError(error);
    };

    // Close after some timeout or when done
    return () => eventSource.close();
  } catch (error) {
    onError(error);
  }
}

/**
 * Advanced: Thread-based streaming for persistent conversations
 */
async function streamWithThread(content, title, threadId = null) {
  // Step 1: Create or reuse thread
  let thread = threadId;
  if (!thread) {
    const createResponse = await fetch('http://localhost:2024/threads/create', {
      method: 'POST',
    });
    const threadData = await createResponse.json();
    thread = threadData.thread_id;
  }

  // Step 2: Stream with the thread
  const streamUrl = `http://localhost:2024/runs/stream/${thread}`;

  const requestBody = {
    assistant_id: 'agent',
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
        workflowPath: 'raw_content',
        content,
        title,
        responseFormat: 'json',
      },
    },
    streamMode: ['updates', 'debug'],
  };

  const response = await fetch(streamUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  return {
    thread,
    stream: response.body,
  };
}

// Export for potential use
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    streamTagsFromLangGraph,
    streamWithSSE,
    streamWithThread,
    exampleStreamingUsage,
  };
}

