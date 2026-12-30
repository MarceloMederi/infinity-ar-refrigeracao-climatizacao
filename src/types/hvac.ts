export type LocationType = 'Casa' | 'Apartamento' | 'Empresa';

export type PortfolioCategory = 'Todos' | 'Instalação' | 'Manutenção';

export interface PortfolioProject {
  id: string;
  category: Exclude<PortfolioCategory, 'Todos'>;
  title: string;
  location: string;
  equipment: string;
  metricValue: string;
  metricLabel: string;
  imageUrl: string;
  videoUrl?: string;
  challenge: string;
  solution: string;
}

export interface Testimonial {
  id: string;
  name: string;
  role: string;
  organization: string;
  service: string;
  quote: string;
  outcome: string;
}

export interface Appointment {
  id: string;
  status?: 'pending' | 'contracted' | 'completed' | 'cancelled';
  requestType?: 'standard' | 'priority_quote';
  priorityStatus?: 'requested' | 'awaiting_signal' | 'confirmed' | 'expired';
  priorityConflictAtRequest?: boolean;
  priorityReviewExpiresAt?: string;
  priorityHoldExpiresAt?: string;
  priorityTotalAmount?: number;
  prioritySignalAmount?: number;
  prioritySignalRequestedAt?: string;
  prioritySignalConfirmedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  statusHistory?: Array<{
    field: 'status' | 'priorityStatus';
    from: string;
    to: string;
    changedAt: string;
    changedBy: string;
  }>;
  service: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  travelBufferMinutes: number;
  name: string;
  phone: string;
  clientEmail?: string;
  cep: string;
  locationType: LocationType;
  companyName?: string;
  reference?: string;
  apartmentNumber?: string;
  block?: string;
  city: string;
  state: string;
  street: string;
  number: string;
  neighborhood: string;
  notes?: string;
  equipmentModel?: string;
  technicianEmail: string;
  googleEventId?: string;
  googleEventLink?: string;
  emailSentViaGmail?: boolean;
  createdAt: string;
}

export interface QuoteRequest {
  id: string;
  service: string;
  equipmentModel?: string;
  btuEstimate?: number;
  name: string;
  phone: string;
  clientEmail?: string;
  cep: string;
  locationType: LocationType;
  companyName?: string;
  reference?: string;
  apartmentNumber?: string;
  block?: string;
  city: string;
  state: string;
  street: string;
  number: string;
  neighborhood: string;
  details: string;
  technicianEmail: string;
  emailSentViaGmail?: boolean;
  createdAt: string;
}

export interface GoogleBusyBlock {
  id: string;
  summary: string;
  startMinutes: number;
  endMinutes: number;
}

export interface TimeSlotOption {
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: string;
}
