import { Outlet } from 'react-router-dom'
import BottomNavigation from '../components/layout/Sidebar.jsx'
import Topbar from '../components/layout/Topbar.jsx'

export default function App() {
  return (
    <div className="min-h-screen bg-warm-ivory">
      <BottomNavigation />
      <div className="min-h-screen min-w-0 md:ml-64">
        <Topbar />
        <main className="min-w-0 px-4 py-6 pb-32 sm:px-6 sm:py-8 md:px-8 md:py-9 md:pb-10 xl:px-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
