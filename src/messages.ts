type MessageValues = Record<string, string | number>;

export type Translate = (message: string, values?: MessageValues) => string;

export const formatMessage: Translate = (message, values) =>
  values ? message.replace(/\{(\w+)\}/g, (placeholder, key: string) => String(values[key] ?? placeholder)) : message;
