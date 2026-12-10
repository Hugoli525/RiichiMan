type MessageValues = Record<string, string | number>;

// The source template supplies the English default for callers without a translator.
export type Translate = (message: string, values?: MessageValues) => string;

export const formatMessage: Translate = (message, values) =>
  values ? message.replace(/\{(\w+)\}/g, (placeholder, key: string) => String(values[key] ?? placeholder)) : message;
