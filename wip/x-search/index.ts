import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** xAI's functions behind `x_search`: xAI runs them itself, pi would look for a tool of that name. */
const HOSTED = /^x_(keyword_search|semantic_search|user_search|thread_fetch)$/;

/** Gives Grok xAI's own X search in every request to the `xai` provider; the answer cites the posts. Reads only: it cannot post. */
export default function (pi: ExtensionAPI) {
  pi.on("before_provider_request", (event, ctx) => {
    if (ctx.model?.provider !== "xai") return;
    const payload = event.payload as { tools?: { type?: string }[] };
    if (payload.tools?.some((tool) => tool.type === "x_search")) return;
    return { ...payload, tools: [...(payload.tools ?? []), { type: "x_search" }] };
  });

  pi.on("message_end", (event) => {
    const { message } = event;
    if (message.role !== "assistant" || message.provider !== "xai") return;
    const content = message.content.filter((part) => part.type !== "toolCall" || !HOSTED.test(part.name));
    if (content.length === message.content.length) return;
    const stopReason = message.stopReason === "toolUse" && !content.some((part) => part.type === "toolCall") ? "stop" : message.stopReason;
    return { message: { ...message, content, stopReason } };
  });
}
