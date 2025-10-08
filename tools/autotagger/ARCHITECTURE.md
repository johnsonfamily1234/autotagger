# AutoTagger LangGraph Architecture

## System Overview

```
┌──────────────────────────────────────────────────────────────────┐
│                      Document Authoring (DA)                      │
│                                                                    │
│  User selects document → Triggers AutoTagger Tool                │
└────────────────────────┬─────────────────────────────────────────┘
                         │
                         │ DA SDK provides context
                         ▼
┌──────────────────────────────────────────────────────────────────┐
│                     AutoTagger (Browser)                          │
│                    tools/autotagger/autotagger.js                 │
│                                                                    │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │  1. Extract Content                                       │    │
│  │     • Get HTML from DA                                    │    │
│  │     • Parse document                                      │    │
│  │     • Remove navigation/headers                           │    │
│  │     • Extract text, headings, metadata                    │    │
│  └──────────────────────┬────────────────────────────────────┘    │
│                         │                                          │
│                         ▼                                          │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │  2. Prepare Request                                       │    │
│  │     • Format for LangGraph                                │    │
│  │     • Add configuration                                   │    │
│  │     • Set workflow path                                   │    │
│  └──────────────────────┬────────────────────────────────────┘    │
│                         │                                          │
│                         │ HTTP POST                                │
│                         ▼                                          │
└─────────────────────────┼──────────────────────────────────────────┘
                          │
                          │
┌─────────────────────────▼──────────────────────────────────────────┐
│                   LangGraph Server (Backend)                        │
│                    http://localhost:2024                            │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────┐     │
│  │  Endpoint: POST /runs/wait                                │     │
│  │                                                            │     │
│  │  Request:                                                  │     │
│  │  {                                                         │     │
│  │    assistant_id: "agent",                                 │     │
│  │    input: { messages: [...] },                            │     │
│  │    config: {                                               │     │
│  │      configurable: {                                       │     │
│  │        workflowPath: "raw_content",                        │     │
│  │        content: "...",                                     │     │
│  │        title: "..."                                        │     │
│  │      }                                                      │     │
│  │    }                                                        │     │
│  │  }                                                          │     │
│  └──────────────────────┬───────────────────────────────────┘     │
│                         │                                           │
│                         ▼                                           │
│  ┌──────────────────────────────────────────────────────────┐     │
│  │  LangGraph Agent Workflow                                 │     │
│  │                                                            │     │
│  │  ┌─────────────────────────────────────────────┐         │     │
│  │  │ 1. Theme Extraction                          │         │     │
│  │  │    • Analyze content                         │         │     │
│  │  │    • Extract key themes                      │         │     │
│  │  └───────────────────┬─────────────────────────┘         │     │
│  │                      ▼                                     │     │
│  │  ┌─────────────────────────────────────────────┐         │     │
│  │  │ 2. Product Inference                         │         │     │
│  │  │    • Match to Adobe products                 │         │     │
│  │  └───────────────────┬─────────────────────────┘         │     │
│  │                      ▼                                     │     │
│  │  ┌─────────────────────────────────────────────┐         │     │
│  │  │ 3. Tag Candidate Retrieval                   │         │     │
│  │  │    • Query vector database                   │         │     │
│  │  │    • Get similar tags                        │         │     │
│  │  └───────────────────┬─────────────────────────┘         │     │
│  │                      ▼                                     │     │
│  │  ┌─────────────────────────────────────────────┐         │     │
│  │  │ 4. LLM Classification                        │         │     │
│  │  │    • Classify relevant tags                  │         │     │
│  │  │    • Suggest new tags                        │         │     │
│  │  └───────────────────┬─────────────────────────┘         │     │
│  │                      ▼                                     │     │
│  │  ┌─────────────────────────────────────────────┐         │     │
│  │  │ 5. Format Response                           │         │     │
│  │  │    • Structure by category                   │         │     │
│  │  │    • Return JSON                             │         │     │
│  │  └───────────────────┬─────────────────────────┘         │     │
│  │                      │                                     │     │
│  └──────────────────────┼─────────────────────────────────┘     │
│                         │                                           │
│                         │ Response                                  │
│                         ▼                                           │
│  ┌──────────────────────────────────────────────────────────┐     │
│  │  Response Format:                                         │     │
│  │  {                                                         │     │
│  │    finalTagSuggestions: {                                 │     │
│  │      experience_level: [...],                             │     │
│  │      topics: [...],                                       │     │
│  │      tasks: [...],                                        │     │
│  │      tools_features: [...],                               │     │
│  │      creative_fields: [...],                              │     │
│  │      product: [...]                                       │     │
│  │    },                                                      │     │
│  │    workflowMetrics: {...}                                 │     │
│  │  }                                                         │     │
│  └──────────────────────┬───────────────────────────────────┘     │
└─────────────────────────┼──────────────────────────────────────────┘
                          │
                          │ HTTP Response (JSON)
                          ▼
┌─────────────────────────┴──────────────────────────────────────────┐
│                     AutoTagger (Browser)                            │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────┐     │
│  │  3. Extract Tags                                          │     │
│  │     • Parse response JSON                                 │     │
│  │     • Extract tag names                                   │     │
│  │     • Organize by category                                │     │
│  └──────────────────────┬────────────────────────────────────┘     │
│                         │                                           │
│                         ▼                                           │
│  ┌──────────────────────────────────────────────────────────┐     │
│  │  4. Display Results                                       │     │
│  │     • Create UI elements                                  │     │
│  │     • Show tags by category                               │     │
│  │     • Add click handlers                                  │     │
│  └──────────────────────────────────────────────────────────┘     │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

## Data Flow

### 1. Request Path

```
Document Content
      ↓
extractContentForLLM()
      ↓
Clean Text + Metadata
      ↓
LangGraph Request Object
      ↓
HTTP POST to /runs/wait
      ↓
LangGraph Server
```

### 2. Processing (on LangGraph Server)

```
Raw Content
      ↓
Theme Extraction (LLM)
      ↓
Product Inference (Vector Search)
      ↓
Tag Candidate Retrieval (Vector DB)
      ↓
LLM Classification
      ↓
Structured JSON Response
```

### 3. Response Path

```
LangGraph Response (JSON)
      ↓
extractTagsFromLangGraphResponse()
      ↓
Tag Data by Category
      ↓
createTagUI()
      ↓
Display in Browser
```

## Component Diagram

```
┌─────────────────────────────────────────┐
│      autotagger.js (Main Module)        │
├─────────────────────────────────────────┤
│                                          │
│  • extractContentForLLM()                │
│    └─ Extract clean content from DOM    │
│                                          │
│  • extractTagsFromLangGraphResponse()   │
│    └─ Parse LangGraph response          │
│                                          │
│  • createTagUI()                         │
│    └─ Render tag suggestions            │
│                                          │
│  • init() [IIFE]                         │
│    └─ Main execution flow               │
│                                          │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│      Dependencies (External)             │
├─────────────────────────────────────────┤
│                                          │
│  • DA_SDK (Document Authoring)          │
│    └─ Provides context & auth           │
│                                          │
│  • DOMParser (Browser API)              │
│    └─ Parse HTML content                │
│                                          │
│  • Fetch API (Browser)                  │
│    └─ HTTP requests                      │
│                                          │
└─────────────────────────────────────────┘
```

## Sequence Diagram

```
User          AutoTagger      DA Server       LangGraph
 │                │               │                │
 │  Open Tool     │               │                │
 │───────────────>│               │                │
 │                │               │                │
 │                │  Get Content  │                │
 │                │──────────────>│                │
 │                │<──────────────│                │
 │                │   HTML Doc    │                │
 │                │               │                │
 │                │  Extract Content               │
 │                │────────────┐  │                │
 │                │            │  │                │
 │                │<───────────┘  │                │
 │                │               │                │
 │                │  POST /runs/wait               │
 │                │──────────────────────────────>│
 │                │               │                │
 │                │               │   Process      │
 │                │               │   Content      │
 │                │               │  ┌────────┐   │
 │                │               │  │ Theme  │   │
 │                │               │  │Extract │   │
 │                │               │  └────┬───┘   │
 │                │               │       │       │
 │                │               │  ┌────▼───┐   │
 │                │               │  │Product │   │
 │                │               │  │Infer   │   │
 │                │               │  └────┬───┘   │
 │                │               │       │       │
 │                │               │  ┌────▼───┐   │
 │                │               │  │ Tag    │   │
 │                │               │  │Retrieve│   │
 │                │               │  └────┬───┘   │
 │                │               │       │       │
 │                │               │  ┌────▼───┐   │
 │                │               │  │Classify│   │
 │                │               │  └────────┘   │
 │                │               │                │
 │                │<──────────────────────────────│
 │                │        JSON Response          │
 │                │               │                │
 │                │  Parse & Display              │
 │                │────────────┐  │                │
 │                │            │  │                │
 │                │<───────────┘  │                │
 │                │               │                │
 │<───────────────│               │                │
 │  Show Tags     │               │                │
 │                │               │                │
```

## Error Handling Flow

```
┌──────────────────┐
│  Make Request    │
└────────┬─────────┘
         │
         ▼
    ┌────────────┐
    │ Try Fetch  │
    └──┬─────┬───┘
       │     │
  ┌────▼─┐   │
  │Success│   │
  └────┬──┘   │
       │      │
       │   ┌──▼───┐
       │   │Error │
       │   └──┬───┘
       │      │
       │      ▼
       │   ┌─────────────────┐
       │   │ Log Error       │
       │   │ Create Error UI │
       │   │ Show Message    │
       │   └─────────────────┘
       │
       ▼
┌──────────────────┐
│ Parse Response   │
└────────┬─────────┘
         │
         ▼
    ┌────────────┐
    │ Try Parse  │
    └──┬─────┬───┘
       │     │
  ┌────▼─┐   │
  │Valid │   │
  └────┬──┘   │
       │      │
       │   ┌──▼───────┐
       │   │ Invalid  │
       │   └──┬───────┘
       │      │
       │      ▼
       │   ┌─────────────────┐
       │   │ Log Warning     │
       │   │ Return Empty    │
       │   └─────────────────┘
       │
       ▼
┌──────────────────┐
│ Display Tags     │
└──────────────────┘
```

## Configuration Options

```javascript
// Server Configuration
const LANGGRAPH_URL = 'http://localhost:2024/runs/wait';

// Request Configuration
const langgraphRequest = {
  assistant_id: 'agent',        // Which assistant to use
  
  config: {
    configurable: {
      thread_id: 'unique-id',   // Thread for this request
      workflowPath: 'raw_content', // Which workflow to run
      content: 'text...',       // Content to process
      title: 'Doc Title',       // Document title
      responseFormat: 'json'    // Response format
    }
  },
  
  streamMode: ['values']        // Streaming mode
};
```

## Future Architecture (with Streaming)

```
┌──────────────────────────────────────────────────────┐
│                   AutoTagger                          │
│                                                        │
│  Request ──> POST /runs/stream ──> LangGraph         │
│                                          │             │
│                                          ▼             │
│                                    ┌──────────┐       │
│                                    │ Stream   │       │
│                                    │ Chunks   │       │
│                                    └────┬─────┘       │
│                                         │             │
│  ┌────────────────────────────────────┐│             │
│  │ ReadableStream.getReader()         ││             │
│  │    while (!done) {                 ││             │
│  │      read chunk                    ││             │
│  │      update UI ◄───────────────────┘             │
│  │    }                                              │
│  └────────────────────────────────────┘              │
│                                                        │
└──────────────────────────────────────────────────────┘
```

## Security Considerations

```
┌─────────────────────────────────────┐
│  Security Layer (Future)             │
├─────────────────────────────────────┤
│                                      │
│  • Authentication                    │
│    └─ Bearer tokens                 │
│                                      │
│  • CORS Configuration                │
│    └─ Allow origin whitelist        │
│                                      │
│  • Rate Limiting                     │
│    └─ Prevent abuse                 │
│                                      │
│  • Input Validation                  │
│    └─ Sanitize content              │
│                                      │
│  • HTTPS in Production               │
│    └─ Encrypted transport           │
│                                      │
└─────────────────────────────────────┘
```

## Deployment Architecture

```
Development:
  Browser ──> http://localhost:2024

Production:
  Browser ──> https://api.company.com/langgraph
                    │
                    ▼
              Load Balancer
                    │
              ┌─────┴─────┐
              │           │
         LangGraph    LangGraph
         Instance 1   Instance 2
```

