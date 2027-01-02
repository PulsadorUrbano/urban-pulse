// Contrato de eventos v1 independiente del almacenamiento y del transporte concreto.
export const ACTIONS = [
  'incident.created',
  'incident.status_changed',
  'incident.priority_changed',
  'incident.assignment_changed',
  'incident.images_added',
] as const;
export type EventAction = (typeof ACTIONS)[number];
export type EventActor =
  | { type: 'user'; id: string; role: string }
  | { type: 'service'; id: 'backend.priority' };
export type ChangeValue = string | null | string[];
export type EventChange = { before: ChangeValue; after: ChangeValue };
export interface ValidatedEvent {
  schemaVersion: 1;
  eventId: string;
  incidentId: string;
  incidentVersion: number;
  action: EventAction;
  actor: EventActor;
  occurredAt: string;
  correlationId: string;
  reason: { text: string; truncated: boolean } | null;
  changes: Record<string, EventChange>;
}

export interface EventProperties {
  contentType?: string;
  contentEncoding?: string;
  deliveryMode?: number;
  messageId?: string;
  correlationId?: string;
  type?: string;
}
