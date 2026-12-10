// Plain constants shared by server code and client components (no database imports here)
export const ENQUIRY_STATUSES = ['new', 'in_progress', 'quoted', 'won', 'lost', 'spam'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
