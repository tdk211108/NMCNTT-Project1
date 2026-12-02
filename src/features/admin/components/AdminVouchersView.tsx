'use client';

import { Gift } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Input';
import { SearchableSelect, type SearchableSelectGroup } from '@/components/ui/SearchableSelect';
import { ResponsiveTableWrapper } from '@/components/ui/Table';
import { formatDateTimeVi } from '@/lib/format';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { AdminVoucherRow } from '@/shared/types';
import type { useAdminVouchersController } from '../useAdminVouchersController';

export type AdminVouchersViewProps = ReturnType<typeof useAdminVouchersController>;

function getVoucherStatusBadge(row: AdminVoucherRow) {
  const copy = VI_MESSAGES.admin.vouchers;
  if (row.usedAt) {
    return <Badge variant="default">{copy.statusUsed}</Badge>;
  }
  if (row.notifiedAt) {
    return <Badge variant="success">{copy.statusNotified}</Badge>;
  }
  return <Badge variant="warning">{copy.statusPendingNotify}</Badge>;
}

export function AdminVouchersView({ state, actions }: AdminVouchersViewProps) {
  const copy = VI_MESSAGES.admin.vouchers;

  if (state.isLoading) {
    return <Spinner />;
  }

  const userGroups: SearchableSelectGroup[] = [
    {
      id: 'customers',
      label: copy.selectUserLabel,
      options: state.users.map((u) => ({
        value: u.id,
        label: u.displayName,
        badge: u.username ? `@${u.username}` : undefined,
        meta: u.email ?? undefined,
        keywords: [u.displayName, u.username, u.email].filter(Boolean).join(' '),
      })),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold text-ink">{copy.pageTitle}</h1>
        <p className="text-sm text-ink-muted">{copy.pageSubtitle}</p>
      </div>

      {state.errorMessage ? (
        <EmptyState title={state.errorMessage} />
      ) : (
        <>
          <Card>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                actions.onSubmit();
              }}
              className="flex flex-col gap-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <SearchableSelect
                  label={copy.selectUserLabel}
                  required
                  value={state.userId}
                  groups={userGroups}
                  placeholder={copy.selectUserPlaceholder}
                  searchPlaceholder={copy.searchUserPlaceholder}
                  error={state.userError}
                  triggerTestId={TEST_IDS.admin.voucherUserSelect}
                  searchTestId={TEST_IDS.admin.voucherUserSearch}
                  optionTestId={TEST_IDS.admin.voucherUserOption}
                  onChange={actions.onChangeUserId}
                />

                <Input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  required
                  label={copy.discountPercentLabel}
                  value={state.discountPercentInput}
                  error={state.percentError}
                  data-testid={TEST_IDS.admin.voucherPercentInput}
                  onChange={(event) => actions.onChangeDiscountPercent(event.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label={copy.titleLabel}
                  placeholder={copy.titlePlaceholder}
                  maxLength={120}
                  value={state.title}
                  error={state.titleError}
                  data-testid={TEST_IDS.admin.voucherTitleInput}
                  onChange={(event) => actions.onChangeTitle(event.target.value)}
                />

                <Input
                  label={copy.noteLabel}
                  placeholder={copy.notePlaceholder}
                  maxLength={300}
                  value={state.note}
                  data-testid={TEST_IDS.admin.voucherNoteInput}
                  onChange={(event) => actions.onChangeNote(event.target.value)}
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={state.isSubmitting}
                  data-testid={TEST_IDS.admin.voucherSendButton}
                >
                  <Gift className="h-4 w-4" aria-hidden="true" />
                  <span>{copy.submitButton}</span>
                </Button>
              </div>
            </form>
          </Card>

          <div className="flex flex-col gap-3">
            <h2 className="font-display text-lg font-bold text-ink">{copy.tableTitle}</h2>

            {state.vouchers.length === 0 ? (
              <EmptyState title={copy.tableEmpty} />
            ) : (
              <ResponsiveTableWrapper label={copy.tableTitle}>
                <table
                  data-testid={TEST_IDS.admin.voucherTable}
                  className="w-full min-w-[760px] border-collapse text-left text-sm"
                >
                  <thead>
                    <tr className="border-b border-border bg-surface-subtle">
                      <th className="px-3 py-2.5 font-semibold text-ink-muted">{copy.colCode}</th>
                      <th className="px-3 py-2.5 font-semibold text-ink-muted">{copy.colUser}</th>
                      <th className="px-3 py-2.5 font-semibold text-ink-muted">{copy.colValue}</th>
                      <th className="px-3 py-2.5 font-semibold text-ink-muted">{copy.colSource}</th>
                      <th className="px-3 py-2.5 font-semibold text-ink-muted">{copy.colStatus}</th>
                      <th className="px-3 py-2.5 font-semibold text-ink-muted">{copy.colCreated}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.vouchers.map((row) => (
                      <tr
                        key={row.id}
                        data-testid={TEST_IDS.admin.voucherRow(row.id)}
                        className="border-b border-border last:border-b-0"
                      >
                        <td className="px-3 py-2.5 font-mono text-xs font-bold text-ink">
                          {row.code}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col">
                            <span className="font-medium text-ink">{row.userDisplayName}</span>
                            <span className="font-mono text-xs text-ink-muted">
                              {row.userUsername ? `@${row.userUsername}` : row.userEmail ?? ''}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col">
                            <span className="font-mono font-semibold text-accent-ink">
                              -{row.discountPercent}%
                            </span>
                            <span className="text-xs text-ink-muted">{row.title}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={row.source === 'admin_gift' ? 'accent' : 'default'}>
                            {row.source === 'admin_gift' ? copy.sourceAdminGift : copy.sourceWheel}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">{getVoucherStatusBadge(row)}</td>
                        <td className="px-3 py-2.5 font-mono text-xs tabular-nums text-ink-muted">
                          {formatDateTimeVi(row.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            )}
          </div>
        </>
      )}
    </div>
  );
}
