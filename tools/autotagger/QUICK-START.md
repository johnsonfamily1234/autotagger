# AutoTagger LangGraph - Quick Start Guide

## Prerequisites

### 1. LangGraph Server Running
Make sure your LangGraph server is running on port 2024:

```bash
# Check if server is running
curl http://localhost:2024/health

# Expected response: { "status": "ok" } or similar
```

### 2. Server Requirements
Your LangGraph server should have:
- An `agent` assistant configured
- A `raw_content` workflow path available
- Ability to return `finalTagSuggestions` in responses

## Testing the Integration

### Step 1: Open the AutoTagger Tool

1. Navigate to Document Authoring
2. Select a document
3. Open the AutoTagger tool

### Step 2: Monitor the Console

Open your browser's DevTools (F12) and watch the Console tab for:

```
=== CALLING LANGGRAPH V2 AUTOTAGGER ===
Content length: 1234
Content ID: org/repo/path

Request body: { ... }

=== LANGGRAPH RESPONSE ===
Full response: { ... }

=== EXTRACTED TAG DATA ===
Tag data: { ... }
```

### Step 3: View Results

The UI should display tags organized by category:
- Experience Level
- Topics
- Tasks
- Tools & Features
- Creative Fields
- Product

## Expected Request Format

The AutoTagger sends this request to your server:

```json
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
      "thread_id": "autotagger-1696800000000",
      "workflowPath": "raw_content",
      "content": "Document content here...",
      "title": "Document Title",
      "responseFormat": "json"
    }
  },
  "streamMode": ["values"]
}
```

## Expected Response Format

Your server should return:

```json
{
  "finalTagSuggestions": {
    "experience_level": [
      { "tag_name": "Beginner", "tag_id": "xyz..." }
    ],
    "topics": [
      { "tag_name": "HTML", "tag_id": "abc..." },
      { "tag_name": "Content creation", "tag_id": "def..." }
    ],
    "tasks": [
      { "tag_name": "Create forms", "tag_id": "ghi..." }
    ],
    "tools_features": [],
    "creative_fields": [
      { "tag_name": "Graphic design", "tag_id": "jkl..." }
    ],
    "product": []
  }
}
```

## Troubleshooting

### Problem: Connection Refused

**Error Message:**
```
Failed to connect to LangGraph server.
Make sure the server is running at http://localhost:2024/runs/wait
```

**Solutions:**
1. Check if server is running: `curl http://localhost:2024/health`
2. Start your LangGraph server
3. Verify the port is correct (2024)
4. Check firewall settings

### Problem: No Tags Displayed

**Check Console for:**
```javascript
{
  experience_level: [],
  topics: [],
  tasks: [],
  // ... all empty
}
```

**Solutions:**
1. Verify response has `finalTagSuggestions`
2. Check tag format: `{ tag_name: "...", tag_id: "..." }`
3. Ensure categories match expected names
4. Review server logs for processing errors

### Problem: Wrong Response Format

**Error in Console:**
```
No finalTagSuggestions found in response
```

**Solutions:**
1. Check your server's response structure
2. Modify `extractTagsFromLangGraphResponse()` if needed
3. Ensure response is valid JSON
4. Verify content-type header is `application/json`

## Configuration

### Change Server URL

Edit `autotagger.js` line ~386:

```javascript
// Local development
const LANGGRAPH_URL = 'http://localhost:2024/runs/wait';

// Staging
const LANGGRAPH_URL = 'https://staging.langgraph.company.com/runs/wait';

// Production
const LANGGRAPH_URL = 'https://langgraph.company.com/runs/wait';
```

### Add Custom Configuration

Modify the request object in `autotagger.js`:

```javascript
const langgraphRequest = {
  assistant_id: 'agent',
  input: { messages: [...] },
  config: {
    configurable: {
      // Standard config
      workflowPath: 'raw_content',
      content: contentForLLM,
      title: documentTitle,
      
      // Add your custom config
      customParam: 'value',
      anotherParam: 123,
    }
  }
};
```

## Example Test Document

For testing, use a document with this content:

```
Title: Getting Started with HTML Forms

This tutorial will teach you how to create interactive HTML forms
for your website. Perfect for beginners who want to learn web development.

Topics covered:
- Form elements
- Input validation
- Submit buttons
- Form styling

Tools needed:
- Text editor
- Web browser
- Basic HTML knowledge
```

**Expected Tags:**
- Experience Level: Beginner
- Topics: HTML, Web Development, Forms
- Tasks: Create forms, Interactive forms
- Creative Fields: Web Design

## Verification Checklist

- [ ] Server running on correct port
- [ ] Server returns expected response format
- [ ] Tags display in UI
- [ ] Categories are correctly populated
- [ ] Error handling works (stop server to test)
- [ ] Console logs show detailed information
- [ ] Request body is correct
- [ ] Response parsing works

## Next Steps

Once the basic POC is working:

1. **Test with Various Documents**
   - Try different content types
   - Verify tag accuracy
   - Check edge cases

2. **Monitor Performance**
   - Check response times
   - Look for bottlenecks
   - Optimize if needed

3. **Consider Enhancements**
   - Add streaming support
   - Implement error retry logic
   - Add loading indicators
   - Configure server URL via UI

## Getting Help

If you encounter issues:

1. **Check Console Logs**
   - Request details logged
   - Response data logged
   - Error messages logged

2. **Review Documentation**
   - `LANGGRAPH-README.md` - Full documentation
   - `ARCHITECTURE.md` - System architecture
   - `IMPLEMENTATION-SUMMARY.md` - Implementation details

3. **Test Server Directly**
   ```bash
   curl -X POST http://localhost:2024/runs/wait \
     -H "Content-Type: application/json" \
     -d '{
       "assistant_id": "agent",
       "input": {
         "messages": [{"role": "user", "content": "test"}]
       },
       "config": {
         "configurable": {
           "workflowPath": "raw_content",
           "content": "test content"
         }
       }
     }'
   ```

## Reference Files

- `autotagger.js` - Main implementation
- `streaming-example.js` - Streaming reference
- `LANGGRAPH-README.md` - Full documentation
- `ARCHITECTURE.md` - Architecture diagrams
- `IMPLEMENTATION-SUMMARY.md` - Summary

---

**Last Updated**: 2025-10-08
**Version**: 1.0.0 (POC)

