export type VoucherKind = 'order_percent' | 'free_product';
export type VoucherSource = 'wheel' | 'admin_gift';
export type WheelOutcome =
  | 'none'
  | 'discount_5'
  | 'discount_10'
  | 'discount_15'
  | 'hatsune_miku_5080';

export interface AppliedVoucherSummary {
  id: string;
  code: string;
  title: string;
  kind: VoucherKind;
  discountPercent: number;
  targetProductId: string | null;
}

export interface UserVoucherItem extends AppliedVoucherSummary {
  source: VoucherSource;
  note: string | null;
  usedAt: string | null;
  usedOrderId: string | null;
  createdAt: string;
}

export interface WheelSpinRecord {
  id: string;
  outcome: WheelOutcome;
  voucherCode: string | null;
  voucherTitle: string | null;
  createdAt: string;
}

export interface VoucherHubResponse {
  spinCredits: number;
  vouchers: UserVoucherItem[];
  recentSpins: WheelSpinRecord[];
}

export interface WheelSpinResponse {
  outcome: WheelOutcome;
  spinCredits: number;
  voucher: UserVoucherItem | null;
  spin: WheelSpinRecord;
}

export interface VoucherNotificationItem {
  id: string;
  code: string;
  title: string;
  discountPercent: number;
  note: string | null;
  createdAt: string;
}

export interface AdminUserOption {
  id: string;
  displayName: string;
  username: string | null;
  email: string | null;
}

export interface AdminVoucherRow extends UserVoucherItem {
  userId: string;
  userDisplayName: string;
  userUsername: string | null;
  userEmail: string | null;
  notifiedAt: string | null;
}

export interface AdminVoucherListResponse {
  users: AdminUserOption[];
  vouchers: AdminVoucherRow[];
}
