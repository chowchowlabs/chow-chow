export async function api(url, data, signal) {
  const response = await fetch(url, data === undefined ? {signal} : {method:"POST", signal,
    headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)});
  const body = await response.json();
  if (!response.ok || body.error) throw Error(body.error || "Chow Chow could not complete the request.");
  return body;
}

export function historyFor(thread) {
  return thread.messages.slice(-10).flatMap(m => [
    {role:"user",parts:[{text:m.q}]},
    {role:"model",parts:[{text:[m.text, ...(m.notice ? ["[Turn ended: " + m.notice + "]"] : []), ...(m.ids || []).map(id => "Journal entry ID " + id)].join("\n")}]}
  ]).filter(turn => turn.parts[0].text);
}

async function readFlashReply(profile, contents, signal, onText) {
  const response = await fetch("/api/live/text", {method:"POST", signal, headers:{"Content-Type":"application/json"},
    body:JSON.stringify({profile, contents, stream:true})});
  if (!response.ok) throw Error((await response.json()).error || "Chow Chow could not finish the reply.");
  const parts = [];
  let finishReason = "", pending = "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  function receive(line) {
    if (!line.trim()) return;
    const packet = JSON.parse(line);
    if (packet.error) throw Error(typeof packet.error === "string" ? packet.error : "Gemini could not finish the reply.");
    const candidate = packet.candidates?.[0];
    for (const part of candidate?.content?.parts || []) {
      // Retain the original parts and signatures for Gemini's next tool round.
      parts.push(part);
      if (part.text && !part.thought) onText(part.text);
    }
    if (candidate?.finishReason) finishReason = candidate.finishReason;
  }
  try {
    while (true) {
      const {value,done} = await reader.read();
      pending += decoder.decode(value, {stream:!done});
      const lines = pending.split("\n");
      pending = lines.pop();
      for (const line of lines) receive(line);
      if (done) break;
    }
    receive(pending);
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  if (finishReason !== "STOP" || !parts.length)
    throw Error(finishReason === "MAX_TOKENS" ? "Reply reached the length limit." : "The reply ended early.");
  return {role:"model",parts};
}

export async function flashTurn({profile, history, question, image, tool, signal, onText, onFinal}) {
  const input = [{text:question}];
  if (image) input.push({inlineData:{mimeType:"image/jpeg",data:image.split(",")[1]}});
  const contents = [...history, {role:"user",parts:input}];
  for (let n = 0; n < 8; n++) {
    signal.throwIfAborted();
    const reply = await readFlashReply(profile, contents, signal, onText);
    contents.push(reply);
    const calls = reply.parts.filter(p => p.functionCall).map(p => p.functionCall);
    if (!calls.length) {
      if (!reply.parts.some(p=>!p.thought && p.text?.trim())) throw Error("Chow Chow did not return an answer.");
      return;
    }
    if (reply.parts.some(p=>!p.thought && p.text?.trim())) onText("\n\n");
    const parts = [];
    for (const call of calls) {
      signal.throwIfAborted();
      const response = await tool(call);
      if (call.name === "meal_specialist" && response.text && onFinal) {
        signal.throwIfAborted();
        onFinal(response.text);
        return;
      }
      parts.push({functionResponse:{name:call.name,...(call.id && {id:call.id}),response}});
    }
    contents.push({role:"user",parts});
  }
  throw Error("The request took too many steps. Please try a more specific question.");
}
