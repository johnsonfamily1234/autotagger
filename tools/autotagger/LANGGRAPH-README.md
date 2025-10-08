# AutoTagger LangGraph Integration

This document explains how the AutoTagger has been updated to connect to a LangGraph server for content tagging.

## Overview

The AutoTagger now uses a LangGraph-based backend service instead of the previous "v1" API. This provides more sophisticated content analysis and tag suggestions through a LangGraph agent workflow.

## Architecture

### Stateless Request Pattern

The current implementation uses the **stateless `runs/wait` approach**, which is simpler and suitable for basic proof-of-concept work:

- Single HTTP POST request to `http://localhost:2024/runs/wait`
- No thread management required (each request creates a temporary thread)
- Waits for complete response before returning
- Perfect for simple request/response flows

### Request Format

```javascript
{
  "assistant_id": "agent",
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
      "thread_id": "autotagger-{timestamp}",
      "workflowPath": "raw_content",
      "content": "{extracted content from document}",
      "title": "{document title}",
      "responseFormat": "json"
    }
  },
  "streamMode": ["values"]
}
```

### Response Format

The LangGraph server returns a response with the following structure:

```javascript
{
  "finalTagSuggestions": {
    "experience_level": [
      { "tag_name": "Beginner", "tag_id": "..." }
    ],
    "topics": [
      { "tag_name": "HTML", "tag_id": "..." },
      { "tag_name": "Content creation", "tag_id": "..." }
    ],
    "tasks": [...],
    "tools_features": [...],
    "creative_fields": [...],
    "product": [...]
  },
  // ... additional workflow metadata
}
```

## Implementation Details

### Key Functions

1. **`extractTagsFromLangGraphResponse(lgData)`**
   - Extracts tag suggestions from the LangGraph response
   - Transforms the response format to match the existing UI expectations
   - Returns an object with tags organized by category

2. **Modified `init()` function**
   - Connects to LangGraph server at `http://localhost:2024/runs/wait`
   - Sends content extracted from the document
   - Handles errors gracefully with user-friendly error messages
   - Uses existing `createTagUI()` to display results

### Content Extraction

The AutoTagger extracts content from the document using `extractContentForLLM()`, which:
- Removes navigation, headers, footers
- Extracts headings, paragraphs, and list items
- Includes metadata from the document
- Creates a clean text representation optimized for LLM processing

## Usage

### Prerequisites

1. **LangGraph Server Running**
   ```bash
   # Make sure your LangGraph server is running on port 2024
   # The server should be accessible at http://localhost:2024
   ```

2. **Server Configuration**
   - The server must have an `agent` assistant configured
   - The `raw_content` workflow path should be available
   - The workflow should return `finalTagSuggestions` in the response

### Testing

1. Open the AutoTagger tool in your browser
2. Load a document from Document Authoring
3. The tool will automatically extract content and send it to LangGraph
4. Tag suggestions will be displayed in the UI

### Error Handling

If the LangGraph server is not available, you'll see an error message:
- **Red error box** with connection details
- **Console logs** showing the full error for debugging
- **Request details** logged to console for troubleshooting

## Future Enhancements

### Streaming Support

For real-time feedback during processing, you could implement streaming:

```javascript
// Using native JavaScript ReadableStream
const response = await fetch('http://localhost:2024/runs/stream', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(request)
});

const reader = response.body.getReader();
const decoder = new TextDecoder();

while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  
  const chunk = decoder.decode(value);
  // Process streaming chunk
  console.log('Received chunk:', chunk);
}
```

### Thread Management

For persistent conversations or multi-step workflows:

1. Create a thread: `POST /threads/create`
2. Use thread ID in subsequent requests
3. Access conversation history
4. Support interrupts for human-in-the-loop interactions

## Comparison: V1 vs V2

| Feature | V1 (Old) | V2 (LangGraph) |
|---------|----------|----------------|
| Endpoint | `cchome-dev.adobe.io` | `localhost:2024` |
| Method | Simple tagging API | Agent-based workflow |
| Response | Tag arrays by category | Structured JSON with metadata |
| Flexibility | Fixed workflow | Configurable workflows |
| Streaming | Not supported | Supported (not yet implemented) |
| Human-in-loop | No | Yes (via interrupts) |

## Configuration

You can modify the LangGraph server URL in `autotagger.js`:

```javascript
const LANGGRAPH_URL = 'http://localhost:2024/runs/wait';
```

For production, you might want to:
- Use environment variables for the URL
- Add authentication headers
- Configure retry logic
- Add request timeouts

## Troubleshooting

### Server Connection Issues

**Problem**: "Failed to connect to LangGraph server"

**Solutions**:
1. Verify server is running: `curl http://localhost:2024/health`
2. Check firewall settings
3. Ensure port 2024 is not blocked
4. Review server logs for errors

### Response Format Errors

**Problem**: Tags not displaying correctly

**Solutions**:
1. Check console logs for the full response
2. Verify `finalTagSuggestions` exists in response
3. Ensure tag objects have `tag_name` property
4. Check that categories match expected names

### Content Extraction Issues

**Problem**: Poor tag suggestions

**Solutions**:
1. Review extracted content in console logs
2. Verify content extraction is not removing too much
3. Check that metadata is being included
4. Ensure text length is reasonable (not too short/long)

## Development Tips

1. **Console Logging**: The implementation includes extensive console logging for debugging
2. **Error Messages**: User-friendly error UI shows connection issues
3. **Request Body**: Full request is logged to console for inspection
4. **Response Data**: All response data is logged for troubleshooting

## Resources

- [LangGraph Documentation](https://langchain-ai.github.io/langgraph/)
- [LangGraph SDK](https://www.npmjs.com/package/@langchain/langgraph-sdk)
- AutoTagger V2 Frontend (reference implementation)

