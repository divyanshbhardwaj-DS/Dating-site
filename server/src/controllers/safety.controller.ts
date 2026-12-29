import type { Request, Response } from 'express';
import { blockUser, unblockUser } from '../services/block.service.js';
import {
  adminListModerationActions,
  adminListReports,
  adminResolveReport,
  adminSetUserStatus,
  createReport,
  listBlockedUsers,
  listMyReports,
} from '../services/safety.service.js';

function param(req: Request, name: string): string {
  const raw = req.params[name];
  return String((Array.isArray(raw) ? raw[0] : raw) || '');
}

// ---------------------------------------------------------------------------
// Member-facing safety endpoints
// ---------------------------------------------------------------------------

export async function postReport(req: Request, res: Response): Promise<void> {
  const result = await createReport({
    reporterId: req.user!.id,
    targetType: String(req.body.target_type || ''),
    targetId: String(req.body.target_id || ''),
    reason: String(req.body.reason || ''),
    details: req.body.details ?? null,
  });
  res.status(result.duplicate ? 200 : 201).json(result);
}

export async function getMyReports(req: Request, res: Response): Promise<void> {
  const reports = await listMyReports(req.user!.id);
  res.json({ reports });
}

export async function getBlockedUsers(req: Request, res: Response): Promise<void> {
  const payload = await listBlockedUsers(req.user!.id);
  res.json(payload);
}

export async function postBlock(req: Request, res: Response): Promise<void> {
  const result = await blockUser(req.user!.id, param(req, 'userId'));
  res.status(201).json(result);
}

export async function deleteBlock(req: Request, res: Response): Promise<void> {
  const result = await unblockUser(req.user!.id, param(req, 'userId'));
  res.json(result);
}

// ---------------------------------------------------------------------------
// Admin moderation dashboard endpoints
// ---------------------------------------------------------------------------

export async function adminListReportsHandler(req: Request, res: Response): Promise<void> {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const page = Number.parseInt(String(req.query.page || '1'), 10) || 1;
  const limit = Number.parseInt(String(req.query.limit || '25'), 10) || 25;
  res.json(await adminListReports({ status, page, limit }));
}

export async function adminResolveReportHandler(req: Request, res: Response): Promise<void> {
  const payload = await adminResolveReport({
    reportId: param(req, 'reportId'),
    adminId: req.admin!.id,
    action: String(req.body.action || ''),
    note: req.body.note ?? null,
    suspendDays: req.body.suspendDays ?? req.body.suspend_days ?? null,
    removeContent: req.body.removeContent ?? req.body.remove_content ?? null,
  });
  res.json(payload);
}

export async function adminListModerationActionsHandler(req: Request, res: Response): Promise<void> {
  const page = Number.parseInt(String(req.query.page || '1'), 10) || 1;
  const limit = Number.parseInt(String(req.query.limit || '50'), 10) || 50;
  res.json(await adminListModerationActions({ page, limit }));
}

export async function adminSetUserStatusHandler(req: Request, res: Response): Promise<void> {
  const payload = await adminSetUserStatus({
    userId: param(req, 'userId'),
    adminId: req.admin!.id,
    status: String(req.body.status || '') as 'active' | 'suspended' | 'banned',
    reason: req.body.reason ?? null,
    suspendDays: req.body.suspendDays ?? req.body.suspend_days ?? null,
  });
  res.json(payload);
}
