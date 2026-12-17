import type { Request, Response } from 'express';
import {
  deleteMediaForUser,
  getAuthorizedReadyMedia,
  getMediaUrlPayload,
  serializeMedia,
} from '../services/media.service.js';

export async function getMediaMetadata(req: Request, res: Response): Promise<void> {
  const media = await getAuthorizedReadyMedia(String(req.params.mediaId), req.user!.id);
  res.json({ media: serializeMedia(media) });
}

export async function getMediaUrl(req: Request, res: Response): Promise<void> {
  const media = await getAuthorizedReadyMedia(String(req.params.mediaId), req.user!.id);
  const payload = await getMediaUrlPayload(media);
  res.json(payload);
}

export async function deleteMedia(req: Request, res: Response): Promise<void> {
  const media = await deleteMediaForUser(String(req.params.mediaId), req.user!.id);
  res.json({ success: true, mediaId: media.id, status: 'deleted' });
}
