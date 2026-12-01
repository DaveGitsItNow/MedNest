export type Role = 'patient' | 'caregiver';

export interface Profile {
  id: string;
  display_name: string;
  role: Role;
  timezone: string;
  grace_minutes: number;
  reminders_enabled: boolean;
  created_at: string;
}

export interface CareLink {
  patient_id: string;
  caregiver_id: string;
  status: 'pending' | 'active';
  can_view: boolean;
  receives_alerts: boolean;
  can_manage_meds: boolean;
  created_at: string;
  approved_at: string | null;
}

export interface Invite {
  code: string;
  patient_id: string;
  created_at: string;
  expires_at: string;
  used_by: string | null;
  used_at: string | null;
}

export interface Medication {
  id: string;
  patient_id: string;
  name: string;
  strength: string | null;
  instructions: string | null;
  dose_times: string[]; // "HH:MM:SS" in the patient's zone
  quantity_on_hand: number | null;
  units_per_dose: number;
  quantity_set_at: string | null;
  active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DoseEvent {
  id: string;
  patient_id: string;
  medication_id: string;
  scheduled_date: string;
  scheduled_time: string;
  status: 'taken' | 'skipped';
  recorded_at: string;
  recorded_by: string | null;
  recorded_by_name: string | null;
}

export interface MedicationVersion {
  id: number;
  medication_id: string;
  patient_id: string;
  effective_from: string;
  name: string;
  strength: string | null;
  instructions: string | null;
  dose_times: string[];
  units_per_dose: number;
  active: boolean;
  changed_by: string | null;
  changed_by_name: string | null;
  change: 'created' | 'edited' | 'removed' | 'restored' | 'recorded';
}

export interface CirclePerson {
  id: string;
  display_name: string;
  relation: 'patient' | 'family';
}

export interface AppNotification {
  id: string;
  recipient_id: string;
  patient_id: string | null;
  sender_id: string | null;
  kind: 'dose_due' | 'missed_dose' | 'late_confirm' | 'nudge' | 'circle' | 'test' | 'med_change' | 'study';
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  push_sent_at: string | null;
  push_error: string | null;
  push_attempts?: number;
}

export interface AuditEntry {
  id: number;
  at: string;
  actor_id: string | null;
  actor_name: string | null;
  patient_id: string;
  action: string; // e.g. dose_events.insert, care_links.update, medications.refill
  detail: Record<string, unknown>;
}
