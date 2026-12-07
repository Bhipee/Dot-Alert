export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parseNotification(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !['type', 'message'].includes(key))) {
    throw new RequestError(400, 'Expected an object with type and message fields');
  }
  if (!['chat', 'important', 'info'].includes(value.type)) {
    throw new RequestError(400, 'type must be chat, important, or info');
  }
  if (typeof value.message !== 'string' || !value.message.trim() || value.message.length > 2500) {
    throw new RequestError(400, 'message must contain text and be at most 2500 UTF-16 units');
  }
  return { type: value.type, message: value.message.trim() };
}
