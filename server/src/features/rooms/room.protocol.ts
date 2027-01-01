import { z } from 'zod'
import {
  CONTROL_MODES,
  PROTOCOL_LIMITS,
  ROOM,
  VIDEO_ID_PATTERN,
} from '@music-in-sync/shared'

const thumbnailSchema = z.object({
  url: z.string().url(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  size: z.enum(['sm', 'lg']),
})

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('join'),
    roomCode: z.string().min(ROOM.code.minLength).max(ROOM.code.maxLength),
    clientId: z
      .string()
      .min(PROTOCOL_LIMITS.clientId.minLength)
      .max(PROTOCOL_LIMITS.clientId.maxLength),
    name: z.string().max(ROOM.name.maxLength),
    create: z
      .object({
        maxMembers: z
          .number()
          .int()
          .min(ROOM.members.min)
          .max(ROOM.members.max)
          .optional(),
        controlMode: z.enum(CONTROL_MODES).optional(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal('playback'),
    action: z.enum(['play', 'pause', 'seek', 'next', 'prev', 'jump']),
    position: z
      .number()
      .finite()
      .min(0)
      .max(PROTOCOL_LIMITS.playbackPositionMaxSeconds)
      .optional(),
    songId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal('playback:settings'),
    autoplay: z.boolean().optional(),
    loopQueue: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('room:policy'),
    controlMode: z.enum(CONTROL_MODES),
  }),
  z.object({
    type: z.literal('member:remove'),
    clientId: z
      .string()
      .min(PROTOCOL_LIMITS.clientId.minLength)
      .max(PROTOCOL_LIMITS.clientId.maxLength),
  }),
  z.object({
    type: z.literal('playlist:add'),
    videoId: z.string().regex(VIDEO_ID_PATTERN),
    title: z.string().max(PROTOCOL_LIMITS.playlist.titleMaxLength).optional(),
    artist: z.string().max(PROTOCOL_LIMITS.playlist.artistMaxLength).optional(),
    thumbnail: z.array(thumbnailSchema).max(PROTOCOL_LIMITS.playlist.thumbnailsMax).optional(),
    duration: z
      .string()
      .max(PROTOCOL_LIMITS.playlist.durationMaxLength)
      .nullable()
      .optional(),
  }),
  z.object({ type: z.literal('playlist:remove'), songId: z.string().uuid() }),
  z.object({
    type: z.literal('playlist:move'),
    songId: z.string().uuid(),
    toIndex: z.number().int().min(0).max(PROTOCOL_LIMITS.playlist.moveIndexMax),
  }),
  z.object({ type: z.literal('track:ended'), songId: z.string().uuid() }),
  z.object({ type: z.literal('seek:arrived'), anchorServerTime: z.number().int().min(0) }),
  z.object({ type: z.literal('ping'), clientTime: z.number().finite() }),
  z.object({
    type: z.literal('sync:report'),
    songId: z.string().uuid().nullable(),
    videoId: z.string().regex(VIDEO_ID_PATTERN).nullable(),
    position: z
      .number()
      .finite()
      .min(0)
      .max(PROTOCOL_LIMITS.playbackPositionMaxSeconds),
    paused: z.boolean(),
  }),
])
