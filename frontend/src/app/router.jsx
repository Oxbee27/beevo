import { createBrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import ProtectedRoute from '../routes/ProtectedRoute.jsx'
import PublicOnlyRoute from '../routes/PublicOnlyRoute.jsx'

const loadPage = (loader) => async () => {
  const module = await loader()
  return { Component: module.default }
}

export const router = createBrowserRouter([
  {
    path: '/',
    lazy: loadPage(() => import('../features/landing/pages/LandingPage.jsx')),
  },
  {
    element: <PublicOnlyRoute />,
    children: [
      {
        path: '/login',
        lazy: loadPage(() => import('../features/authentication/pages/LoginPage.jsx')),
      },
      {
        path: '/register',
        lazy: loadPage(() => import('../features/authentication/pages/RegisterPage.jsx')),
      },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: '/platform',
        lazy: loadPage(() => import('../features/platform/pages/PlatformPage.jsx')),
      },
      {
        path: '/app',
        element: <App />,
        children: [
          {
            index: true,
            lazy: loadPage(() => import('../features/dashboard/pages/DashboardPage.jsx')),
          },
          {
            path: 'customers',
            lazy: loadPage(() => import('../features/customers/pages/CustomersPage.jsx')),
          },
          {
            path: 'customers/:id',
            lazy: loadPage(() => import('../features/customers/pages/CustomerProfilePage.jsx')),
          },
          {
            path: 'enquiries',
            lazy: loadPage(() => import('../features/enquiries/pages/EnquiriesPage.jsx')),
          },
          {
            path: 'enquiries/:id',
            lazy: loadPage(() => import('../features/enquiries/pages/EnquiryProfilePage.jsx')),
          },
          {
            path: 'follow-ups',
            lazy: loadPage(() => import('../features/follow-ups/pages/FollowUpsPage.jsx')),
          },
          {
            path: 'follow-ups/:id',
            lazy: loadPage(() => import('../features/follow-ups/pages/FollowUpProfilePage.jsx')),
          },
          {
            path: 'team',
            lazy: loadPage(() => import('../features/team/pages/TeamPage.jsx')),
          },
          {
            path: 'products',
            lazy: loadPage(() => import('../features/products/pages/ProductsPage.jsx')),
          },
          {
            path: 'communication',
            lazy: loadPage(() => import('../features/communication/pages/CommunicationPage.jsx')),
          },
          {
            path: 'communication/settings',
            lazy: loadPage(() => import('../features/communication/pages/BusinessCommunicationSettingsPage.jsx')),
          },
          {
            path: 'wallet',
            lazy: loadPage(() => import('../features/wallet/pages/WalletPage.jsx')),
          },
        ],
      },
    ],
  },
])
