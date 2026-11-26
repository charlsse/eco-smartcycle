/** Resident API v1. source remains explicit until a reviewed production authority exists. */
export interface PortalResident { id: string; name: string; email: string; mobile: string | null; mobile_verified_at: string | null; status: 'pending' | 'active' | 'suspended'; created_at: string }
export interface PortalTransaction { id: string; weight_grams: number; occurred_at: number; status: 'pending' | 'recorded' | 'confirmed' | 'expired' | 'rejected'; points: number | null }
export interface PortalReward { id: string; name: string; description: string; points: number; available: boolean }
export interface ResidentDashboard {
  source: 'mock-central'; resident: PortalResident; balance: number; confirmedContributions: number; pendingCount: number;
  transactions: PortalTransaction[]; rewards: PortalReward[]; redemptions: { id: string; name: string; status: string }[]; redemptionEnabled: false;
}
export interface KioskLink { id: string; sessionId: string; expiresAt: number; url: string; source: 'mock-central' }
export interface LinkStatus { id: string; sessionId: string; status: 'pending' | 'linked' | 'active' | 'cancelled' | 'expired'; expiresAt: number; source: 'mock-central' }
