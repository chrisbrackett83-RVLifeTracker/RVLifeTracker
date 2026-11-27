import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import PublicLayout from './components/PublicLayout'
import Home from './pages/Home'
import Blog from './pages/Blog'
import BlogPost from './pages/BlogPost'
import BlogManage from './pages/BlogManage'
import BlogEditor from './pages/BlogEditor'
import BlogPreview from './pages/BlogPreview'
import Dashboard from './pages/Dashboard'
import Tasks from './pages/Tasks'
import Log from './pages/Log'
import Parts from './pages/Parts'
import Expenses from './pages/Expenses'
import RVProfile from './pages/RVProfile'
import Campgrounds from './pages/Campgrounds'
import Mileage from './pages/Mileage'
import Utilities from './pages/Utilities'
import Budget from './pages/Budget'
import Checklists from './pages/Checklists'
import SetupWizard from './pages/SetupWizard'
import Settings from './pages/Settings'
import Documents from './pages/Documents'
import Inventory from './pages/Inventory'
import ServiceProviders from './pages/ServiceProviders'
import WishList from './pages/WishList'

function AppRoutes() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="text-4xl mb-3">🚐</div>
          <p className="text-gray-500 text-sm">Loading FullTimeRV Wizard…</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/blog" element={<Blog />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
        </Route>
        <Route path="/login" element={<Navigate to="/?login=1" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    )
  }

  // First-time setup wizard
  if (!user.setup_complete) {
    return (
      <Routes>
        <Route path="/setup" element={<SetupWizard />} />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    )
  }

  return (
    <Layout>
      <Routes>
        <Route path="/"            element={<Dashboard />} />
        <Route path="/home"        element={<Home />} />
        <Route path="/tasks"       element={<Tasks />} />
        <Route path="/log"         element={<Log />} />
        <Route path="/parts"       element={<Parts />} />
        <Route path="/expenses"    element={<Expenses />} />
        <Route path="/rv-profile"  element={<RVProfile />} />
        <Route path="/campgrounds" element={<Campgrounds />} />
        <Route path="/mileage"     element={<Mileage />} />
        <Route path="/utilities"   element={<Utilities />} />
        <Route path="/inventory"  element={<Inventory />} />
        <Route path="/service-providers" element={<ServiceProviders />} />
        <Route path="/wishlist" element={<WishList />} />
        <Route path="/budget"      element={<Budget />} />
        <Route path="/checklists"  element={<Checklists />} />
        <Route path="/documents"   element={<Documents />} />
        <Route path="/settings"    element={<Settings />} />
        <Route path="/blog"              element={<Blog />} />
        <Route path="/blog/manage"       element={<BlogManage />} />
        <Route path="/blog/new"          element={<BlogEditor />} />
        <Route path="/blog/edit/:id"     element={<BlogEditor />} />
        <Route path="/blog/preview/:slug" element={<BlogPreview />} />
        <Route path="/blog/:slug"        element={<BlogPost />} />
        <Route path="*"            element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
