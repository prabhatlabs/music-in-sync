import { z } from 'zod'
import { VIDEO_ID_PATTERN } from '@music-in-sync/shared'

const thumbnailSchema = z.object({
  url: z.string().url(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  size: z.enum(['sm', 'lg']),
})

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('join'),
    roomCode: z.string().min(4).max(8),
    clientId: z.string().min(8).max(64),
    name: z.string().max(24),
    create: z
      .object({
        maxMembers: z.number().int().min(2).max(20).optional(),
        controlMode: z.enum(['all', 'host']).optional(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal('playback'),
    action: z.enum(['play', 'pause', 'seek', 'next', 'prev', 'jump']),
    position: z.number().finite().min(0).max(86400).optional(),
    songId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal('playback:settings'),
    autoplay: z.boolean().optional(),
    loopQueue: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('room:policy'),
    controlMode: z.enum(['all', 'host']),
  }),
  z.object({
    type: z.literal('member:remove'),
    clientId: z.string().min(8).max(64),
  }),
  z.object({
    type: z.literal('playlist:add'),
    videoId: z.string().regex(VIDEO_ID_PATTERN),
    title: z.string().max(200).optional(),
    artist: z.string().max(120).optional(),
    thumbnail: z.array(thumbnailSchema).max(2).optional(),
    duration: z.string().max(20).nullable().optional(),
  }),
  z.object({ type: z.literal('playlist:remove'), songId: z.string().uuid() }),
  z.object({
    type: z.literal('playlist:move'),
    songId: z.string().uuid(),
    toIndex: z.number().int().min(0).max(1000),
  }),
  z.object({ type: z.literal('track:ended'), songId: z.string().uuid() }),
  z.object({ type: z.literal('seek:arrived'), anchorServerTime: z.number().int().min(0) }),
  z.object({ type: z.literal('ping'), clientTime: z.number().finite() }),
  z.object({
    type: z.literal('sync:report'),
    songId: z.string().uuid().nullable(),
    videoId: z.string().regex(VIDEO_ID_PATTERN).nullable(),
    position: z.number().finite().min(0).max(86400),
    paused: z.boolean(),
  }),
])
