// ==========================================
// DS INDUSTRIES NEURAL LINK - CLOUDFLARE WORKER BACKEND
// ==========================================

export default {
  async fetch(request, env, ctx) {
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: headers });
    }

    if (request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method Not Allowed" }), { status: 405, headers: { ...headers, "Content-Type": "application/json" } });
    }

    try {
      const body = await request.json();
      const userText = body.message;

      if (!userText) {
        return new Response(JSON.stringify({ error: "No message provided" }), { status: 400, headers: { ...headers, "Content-Type": "application/json" } });
      }

      const GROQ_KEY = "PASTE_YOUR_API_KEY_HERE";

      const toolsDefinitions = [
        {
          type: "function",
          function: {
            name: "get_system_time",
            description: "Returns the current system time.",
            parameters: { type: "object", properties: {} }
          }
        },
        {
          type: "function",
          function: {
            name: "calculate_math",
            description: "Evaluates a mathematical expression.",
            parameters: {
              type: "object",
              properties: {
                expression: { type: "string" }
              },
              required: ["expression"]
            }
          }
        }
      ];

      const executeTool = (name, args) => {
        if (name === "get_system_time") {
          return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
        }

        if (name === "calculate_math") {
          try {
            const result = new Function(`"use strict"; return (${args.expression})`)();
            return `The result is ${result}`;
          } catch {
            return "Error: Invalid mathematical expression.";
          }
        }

        return "Error: Tool not found.";
      };

      const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${GROQ_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-120b",
          messages: [
            { role: "system", content: "You are F.R.I.D.A.Y." },
            { role: "user", content: userText }
          ],
          tools: toolsDefinitions,
          tool_choice: "auto"
        })
      });

      const groqData = await groqResponse.json();
      const message = groqData.choices[0].message;
      let finalReply = "";
      let toolWasUsed = false;

      if (message.tool_calls && message.tool_calls.length > 0) {
        toolWasUsed = true;

        const followUpMessages = [
          { role: "system", content: "Short response based on tool result." },
          { role: "user", content: userText },
          message
        ];

        for (const toolCall of message.tool_calls) {
          const args = JSON.parse(toolCall.function.arguments || "{}");
          const toolResult = executeTool(toolCall.function.name, args);

          followUpMessages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            name: toolCall.function.name,
            content: toolResult
          });
        }

        const finalGroqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${GROQ_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model: "openai/gpt-oss-120b",
            messages: followUpMessages
          })
        });

        const finalGroqData = await finalGroqResponse.json();
        finalReply = finalGroqData.choices[0].message.content;

      } else {
        finalReply = message.content;
      }

      return new Response(JSON.stringify({ 
        reply: finalReply, 
        tool_used: toolWasUsed 
      }), {
        status: 200,
        headers: { ...headers, "Content-Type": "application/json" }
      });

    } catch (error) {
      return new Response(JSON.stringify({ error: "Internal Server Error", details: error.message }), {
        status: 500,
        headers: { ...headers, "Content-Type": "application/json" }
      });
    }
  }
};
