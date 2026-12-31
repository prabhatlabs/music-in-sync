import { Outlet } from 'react-router'
import { Toaster } from '@/components/ui/sonner'
import { AppHeader } from '@/components/layout/AppHeader'
import { DialogHost } from '@/components/dialogs/DialogHost'

export function RootLayout() {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <AppHeader />
      <div className="flex flex-1 flex-col">
        <Outlet />
      </div>
      <Toaster position="bottom-right" richColors />
      <DialogHost />
    </div>
  )
}
