export type Priority = "first" | "additional" | "none";
export type ProcessingStatus = "done" | "processing" | "pending";
export interface Organization {
  id: string;
  name: string;
  shortName: string;
}
export interface RiskIndicator {
  id: string;
  name: string;
  value: number;
  explanation: string;
}
export interface Recommendation {
  id: string;
  title: string;
  description: string;
  source: string;
  status: "example" | "confirmed" | "rejected" | "edited";
}
export interface HistoryEntry {
  date: string;
  user: string;
  action: string;
  comment: string;
}
export interface AnalysisResult {
  indicators: RiskIndicator[];
  recommendations: Recommendation[];
  history: HistoryEntry[];
}
export interface StudentResult {
  workState?: string;
  originalGroup?: string;
  classArchived?: boolean;
  review?: string;
  verified?: boolean;
  archived?: boolean;
  createdAt?: string;
  batchId?: string;
  id: string;
  code: string;
  organizationId: string;
  group: string;
  age: string;
  date: string;
  cycle: string;
  status: ProcessingStatus;
  priority: Priority;
  grounds: string;
  analysis: AnalysisResult;
}
export interface ImportJob {
  id: string;
  name: string;
  date: string;
  count: number;
  status: string;
  progress: number;
}
export interface Report {
  id: string;
  type: string;
  date: string;
  count: number;
}
export interface Filters {
  organization?: string;
  age?: string;
  group?: string;
  cycle?: string;
  status?: string;
  priority?: string;
  search?: string;
}
