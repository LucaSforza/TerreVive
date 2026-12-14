// Language-agnostic messages produced by the model (log entries, errors).
// The model never knows the UI language: a view renders {key, params}
// through its own dictionary (see i18n.ts in the web view).
export interface Message {
  key: string;
  params?: Record<string, string | number | Message>;
  details?: Message[];
}

/** Error carrying a message key: the view renders it in its language. */
export class LocalizedError extends Error {
  readonly key: string;
  readonly params?: Record<string, string | number | Message>;
  readonly details?: Message[];
  constructor(key: string, params?: Record<string, string | number | Message>, details?: Message[]) {
    super(key);
    this.name = 'LocalizedError';
    this.key = key;
    this.params = params;
    this.details = details;
  }
}
