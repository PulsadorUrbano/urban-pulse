export type ConsultaDestinatarios =
  | { notice: 'created' | 'resolved' }
  | { notice: 'assigned'; technicianId: string };

export interface Destinatario {
  userId: string;
  email: string;
}

export interface RespuestaDestinatarios {
  title: string;
  recipients: Destinatario[];
}
