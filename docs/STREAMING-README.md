# AutoTagger with LangGraph Streaming - Complete Guide

## 🎉 Implementation Complete!

The AutoTagger now supports **real-time streaming** from the LangGraph server, providing live progress updates during content processing!

## What Changed

### Before (Stateless POC)
- Single HTTP POST to `/runs/wait`
- Wait for complete response
- No progress feedback

### After (Streaming)
- Create thread via `/threads` endpoint
- Stream responses from `/runs/stream` endpoint
- Real-time progress bar and updates
- Live feedback from each workflow step

## How It Works

### 1. Thread Creation
```javascript
// POST http://localhost:2024/threads
const threadId = await createLangGraphThread();
```

Creates a persistent thread for conversation history.

### 2. Streaming Connection
```javascript
// POST http://localhost:2024/runs/stream
const response = await fetch(STREAM_URL, {
  method: 'POST',
  body: JSON.stringify({
    assistant_id: 'agent',
    thread_id: threadId,
    input: { messages: [...] },
    config: { configurable: {...} },
    streamMode: ['values', 'updates']
  })
});
```

### 3. Reading the Stream
```javascript
const reader = response.body.getReader();
const decoder = new TextDecoder();

while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  
  // Decode and process chunks
  buffer += decoder.decode(value, { stream: true });
  
  // Parse newline-delimited JSON
  const lines = buffer.split('\n');
  for (const line of lines) {
    if (line.trim()) {
      const chunk = JSON.parse(line);
      // Process the chunk
      onUpdate(chunk);
    }
  }
}
```

## UI Components

### Progress Bar
Shows overall completion percentage (10% → 100%)

### Status Text
Displays current operation:
- "Creating thread..."
- "Extracting themes..."
- "Retrieving tag candidates..."
- "Classifying tags with LLM..."
- "Processing complete!"

### Activity Log
Real-time list of operations:
```
[10:30:45 AM]: Creating thread on LangGraph server
[10:30:46 AM]: Thread created: thread-abc123
[10:30:47 AM]: 🎯 Extracting themes from content
[10:30:50 AM]: 🔍 Inferring product from themes
[10:30:53 AM]: 📋 Retrieving tag candidates from database
[10:30:58 AM]: 🤖 Classifying tags with LLM
[10:31:02 AM]: ✓ Validating tag suggestions
[10:31:03 AM]: Stream completed successfully
```

## Workflow Detection

The implementation automatically detects and tracks these workflow steps:

| Step | Progress | Trigger Keywords |
|------|----------|------------------|
| Thread Creation | 10% | (API call complete) |
| Theme Extraction | 40% | "theme", "Theme" |
| Product Inference | 55% | "product", "Product" |
| Tag Retrieval | 70% | "retriev", "Retriev", "candidate" |
| Classification | 85% | "classif", "Classif", "llm" |
| Validation | 95% | "validat", "Validat" |
| Complete | 100% | (stream ends) |

## Streaming Event Types

### 1. Updates Event
```json
{
  "event": "updates",
  "data": {
    "themeExtractionNode": {
      "messages": [...],
      "extractedThemes": [...]
    }
  }
}
```
Sent when a workflow node completes.

### 2. Values Event
```json
{
  "event": "values",
  "data": {
    "finalTagSuggestions": {...},
    "workflowMetrics": {...}
  }
}
```
Sent for the complete state.

### 3. Metadata Event
```json
{
  "event": "metadata",
  "data": {
    "run_id": "...",
    "thread_id": "..."
  }
}
```
Sent with run metadata.

## API Endpoints

### Create Thread
```
POST http://localhost:2024/threads
Content-Type: application/json

{}

Response:
{
  "thread_id": "thread-abc123",
  "created_at": "2025-10-08T10:30:45Z"
}
```

### Stream Run
```
POST http://localhost:2024/runs/stream
Content-Type: application/json

{
  "assistant_id": "agent",
  "thread_id": "thread-abc123",
  "input": {
    "messages": [
      {
        "role": "user",
        "content": "Process this content for tagging"
      }
    ]
  },
  "config": {
    "configurable": {
      "thread_id": "thread-abc123",
      "workflowPath": "raw_content",
      "content": "Document content...",
      "title": "Document Title",
      "responseFormat": "json"
    }
  },
  "streamMode": ["values", "updates"]
}

Response: (Newline-delimited JSON stream)
{"event":"updates","data":{...}}
{"event":"updates","data":{...}}
{"event":"values","data":{...}}
```

## Code Structure

### New Functions

1. **`createLangGraphThread()`**
   - Creates a thread on the server
   - Returns thread ID
   - Handles errors

2. **`streamTagsFromLangGraph(threadId, content, title, onUpdate, onComplete, onError)`**
   - Establishes streaming connection
   - Reads ReadableStream
   - Parses newline-delimited JSON
   - Calls callbacks for updates

3. **`createStreamingUI()`**
   - Creates progress bar
   - Creates status text
   - Creates activity log
   - Returns update functions

### Modified init() Function

The main `init()` function now:
1. Creates streaming UI
2. Creates thread
3. Starts stream
4. Processes updates in real-time
5. Displays final results
6. Removes progress UI after 3 seconds

## Error Handling

### Connection Errors
```javascript
try {
  const threadId = await createLangGraphThread();
  // ...
} catch (error) {
  streamUI.error(error.message);
  // Show error UI
}
```

### Stream Errors
```javascript
async function streamTagsFromLangGraph(...) {
  try {
    // Stream processing
  } catch (error) {
    onError(error);
  }
}
```

### Parse Errors
```javascript
try {
  const chunk = JSON.parse(line);
} catch (parseError) {
  console.warn('Failed to parse chunk:', parseError);
  // Continue processing other chunks
}
```

## Benefits of Streaming

### User Experience
- ✅ **Visual Feedback**: See what's happening in real-time
- ✅ **Progress Tracking**: Know how far along the process is
- ✅ **Transparency**: Understand what each step does
- ✅ **Perceived Performance**: Feels faster even if total time is the same

### Technical
- ✅ **Lower Memory**: Process chunks as they arrive
- ✅ **Better Error Handling**: Detect failures early
- ✅ **Interruptible**: Can cancel long-running operations
- ✅ **Debugging**: See exactly where issues occur

### Future Possibilities
- ✅ **Human-in-the-loop**: Can add interrupts for user decisions
- ✅ **Multi-turn Conversations**: Thread supports follow-up questions
- ✅ **Incremental Results**: Could show tags as they're classified
- ✅ **Progress Animations**: Could animate specific workflow steps

## Testing

### 1. Start LangGraph Server
```bash
# Make sure server is running
curl http://localhost:2024/threads -X POST
```

### 2. Open AutoTagger Tool
Load a document in Document Authoring and trigger the tool.

### 3. Watch the Progress
You should see:
1. Blue progress bar filling up
2. Status text updating
3. Activity log with timestamps
4. Green completion message
5. Tag results display
6. Progress UI disappears after 3 seconds

### 4. Check Console
Look for:
```
=== CALLING LANGGRAPH V2 AUTOTAGGER (STREAMING) ===
Created thread: thread-abc123
🌊 Starting stream with thread: thread-abc123
🌊 Stream chunk: { event: 'updates', ... }
🌊 Stream complete
=== STREAM COMPLETE ===
=== EXTRACTED TAG DATA ===
```

## Troubleshooting

### No Progress Updates
**Problem**: Progress bar stuck at 20%

**Solution**:
1. Check node names in console logs
2. Update workflow step detection keywords
3. Verify `streamMode` includes `['updates']`

### Stream Never Completes
**Problem**: Stuck at "Processing..."

**Solution**:
1. Check server logs for errors
2. Verify stream is actually ending
3. Add timeout handling
4. Check network tab for hanging requests

### Duplicate Updates
**Problem**: Same step logged multiple times

**Solution**:
- Using `workflowSteps` object to track completion
- Only update once per step
- Check node name detection logic

### Parse Errors
**Problem**: "Failed to parse chunk" warnings

**Solution**:
- Verify server sends newline-delimited JSON
- Check for incomplete lines in buffer
- Ensure proper UTF-8 encoding

## Performance Considerations

### Memory Usage
- Stream processing uses minimal memory
- Chunks discarded after processing
- Only final state kept in memory

### Network
- Uses HTTP/1.1 chunked transfer encoding
- Single long-lived connection
- Minimal overhead per chunk

### CPU
- JSON parsing per chunk (lightweight)
- DOM updates batched (smooth animations)
- No heavy computations on client

## Comparison: Stateless vs Streaming

| Feature | Stateless (`/runs/wait`) | Streaming (`/runs/stream`) |
|---------|--------------------------|----------------------------|
| **User Feedback** | None until complete | Real-time progress |
| **Total Time** | Same | Same |
| **Perceived Speed** | Slower | Faster |
| **Memory** | Full response in memory | Chunks processed incrementally |
| **Error Detection** | At end only | During processing |
| **Complexity** | Simple | Moderate |
| **Thread Support** | Optional | Required |
| **Interrupts** | No | Yes (possible) |
| **UI Updates** | One-time | Continuous |

## Future Enhancements

### 1. Interrupt Handling
```javascript
if (chunk.data && chunk.data.__interrupt__) {
  // Show user a decision point
  // Wait for user input
  // Resume with user's choice
}
```

### 2. Cancel Button
```javascript
let streamController;

// Add cancel button
button.onclick = () => {
  if (streamController) {
    streamController.abort();
  }
};
```

### 3. Retry Logic
```javascript
let retryCount = 0;
const maxRetries = 3;

async function streamWithRetry() {
  try {
    await streamTagsFromLangGraph(...);
  } catch (error) {
    if (retryCount < maxRetries) {
      retryCount++;
      setTimeout(streamWithRetry, 1000 * retryCount);
    }
  }
}
```

### 4. Incremental Tag Display
```javascript
onUpdate: (chunk) => {
  if (chunk.data.partialTags) {
    updateTagUI(chunk.data.partialTags);
  }
}
```

### 5. Multi-Document Processing
```javascript
// Process multiple documents with same thread
for (const doc of documents) {
  await streamTagsFromLangGraph(
    threadId, // Reuse thread
    doc.content,
    doc.title,
    ...
  );
}
```

## Browser Compatibility

### ReadableStream Support
- ✅ Chrome 43+
- ✅ Firefox 65+
- ✅ Safari 10.1+
- ✅ Edge 14+

### TextDecoder Support
- ✅ Chrome 38+
- ✅ Firefox 18+
- ✅ Safari 10.1+
- ✅ Edge 79+

### Fetch Streaming Support
- ✅ All modern browsers
- ❌ IE11 (not supported)

## Security Considerations

### CORS
Server must allow streaming:
```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["POST"],
    allow_headers=["*"],
)
```

### Authentication
Add auth headers:
```javascript
headers: {
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${token}`,
}
```

### Timeout
Add request timeout:
```javascript
const controller = new AbortController();
setTimeout(() => controller.abort(), 60000);

fetch(url, {
  signal: controller.signal,
  ...
});
```

## Resources

- **Main Documentation**: `LANGGRAPH-README.md`
- **Architecture**: `ARCHITECTURE.md`
- **Quick Start**: `QUICK-START.md`
- **Implementation Summary**: `IMPLEMENTATION-SUMMARY.md`
- **LangGraph Docs**: https://langchain-ai.github.io/langgraph/
- **Streams API**: https://developer.mozilla.org/en-US/docs/Web/API/Streams_API

---

**Last Updated**: 2025-10-08
**Version**: 2.0.0 (Streaming)
**Status**: ✅ Complete and ready for testing!

