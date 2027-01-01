// Central dialog registry. Adding a new dialog means:
//  1. append its name to DIALOGS
//  2. add its payload type to DialogPayloadMap
//  3. render its component in DialogHost
export const DIALOGS = ['addSong', 'members', 'queue'] as const

export type DialogType = (typeof DIALOGS)[number]

export type DialogPayloadMap = {
  addSong: undefined
  members: undefined
  queue: undefined
}

// Discriminated union so DialogHost can narrow the payload by type.
export type OpenDialog = {
  [T in DialogType]: { id: string; type: T; payload: DialogPayloadMap[T] }
}[DialogType]