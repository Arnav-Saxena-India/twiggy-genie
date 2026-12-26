import { getToolName, isToolUIPart, type ToolSet, type UIMessage } from "ai";
import { pendingPreview } from "./pendingPreview";

// What happened in the chat since the last preview_order.
export function confirmationState(messages: UIMessage[]) {
  const events = messages.flatMap((message) =>
    message.role === "user" ? ["reply"] : message.parts.filter(isToolUIPart).map(getToolName),
  );
  const previewAt = events.lastIndexOf("preview_order");
  const replyAt = events.indexOf("reply", previewAt);
  const userReplied = previewAt !== -1 && replyAt !== -1;
  // place_order was tried after the first reply, so this is the user's second answer
  const askedTwice = userReplied && events.indexOf("place_order", replyAt) !== -1;
  return { userReplied, askedTwice };
}

// The prompt tells the model to wait for a "yes". This makes sure it can't skip the wait:
// place_order only works if the user has sent a message after seeing the preview, typed or spoken.
export function guardPlaceOrder(tools: ToolSet, messages: UIMessage[]): ToolSet {
  let { userReplied, askedTwice } = confirmationState(messages);
  const preview = pendingPreview(messages);
  const { preview_order, place_order } = tools;

  return {
    ...tools,
    preview_order: {
      ...preview_order,
      execute: (input, options) => {
        // new preview, so the user has to answer again
        userReplied = false;
        askedTwice = false;
        return preview_order.execute!(input, options);
      },
    } as typeof preview_order,
    place_order: {
      ...place_order,
      execute: (input, options) => {
        if (!userReplied || !preview) {
          const text = "There is no preview that the user has answered. Call preview_order if needed, show it and wait for their yes";
          return { content: [{ type: "text", text }], isError: true };
        }
        const confirm_high_value = input.confirm_high_value === true && askedTwice;
        // always the preview on the user's screen, whatever id the model sent
        return place_order.execute!({ confirmation_id: preview.confirmation_id, confirm_high_value }, options);
      },
    } as typeof place_order,
  };
}
