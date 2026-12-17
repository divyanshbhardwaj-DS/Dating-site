import type { Request, Response } from 'express';
import { completeUpload, createUploadTicket } from '../services/media.service.js';

export async function presignUpload(req: Request, res: Response): Promise<void> {
  const ticket = await createUploadTicket({
    ownerId: req.user!.id,
    scope: req.body.scope,
    chatId: req.body.chatId,
    category: req.body.category,
    fileName: req.body.fileName,
    contentType: req.body.contentType,
    size: req.body.size,
  });
  res.status(201).json(ticket);
}

export async function completeUploadHandler(req: Request, res: Response): Promise<void> {
  const result = await completeUpload({
    mediaId: req.body.mediaId,
    ownerId: req.user!.id,
    durationMs: req.body.durationMs,
  });
  res.json(result);
}
