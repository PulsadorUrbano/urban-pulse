export type ConsultaDestinatarios =
  | { notice: 'created' | 'resolved' }
  | { notice: 'assigned'; technicianId: string };

export interface Destinatario {
  userId: string;
  email: string;
  /** Móviles a los que enviar el push; vacía si solo recibe correo. */
  pushTokens: string[];
}

export interface RespuestaDestinatarios {
  title: string;
  recipients: Destinatario[];
}
