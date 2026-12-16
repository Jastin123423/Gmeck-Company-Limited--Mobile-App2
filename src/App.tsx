import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/common/Header';
import { Sidebar } from './components/common/Sidebar';
import { MobileDrawer } from './components/common/MobileDrawer';
import { MobileBottomNav } from './components/common/MobileBottomNav';
import { ReceiptModal } from './components/common/ReceiptModal';
import { ToastContainer } from './components/common/ToastContainer';
import { WelcomeSplash } from './components/common/WelcomeSplash';
import { LoginView } from './components/auth/LoginView';
import { canUserSell, getEffectiveSellerPermissions, hasAdminAccess, isShopAdmin } from './utils/permissions';

// Common / Shared Independent Modules
import { DebtManagement } from './components/debt/DebtManagement';
import { NotificationCenter } from './components/notifications/NotificationCenter';

// Seller Views
import { SellerDashboard } from './components/seller/SellerDashboard';
import { NewSalePOS } from './components/seller/NewSalePOS';
import { SellerProducts } from './components/seller/SellerProducts';
import { SellerSales } from './components/seller/SellerSales';
import { SellerReceipts } from './components/seller/SellerReceipts';
import { SellerSettings } from './components/seller/SellerSettings';
import { SellerAssistantRanking } from './components/seller/SellerAssistantRanking';

// Admin Views
import { AdminDashboard } from './components/admin/AdminDashboard';
import { AdminShops } from './components/admin/AdminShops';
import { AdminSales } from './components/admin/AdminSales';
import { AdminProducts } from './components/admin/AdminProducts';
import { AdminInventory } from './components/admin/AdminInventory';
import { AdminSellers } from './components/admin/AdminSellers';
import { AdminPurchases } from './components/admin/AdminPurchases';
import { AdminExpenses } from './components/admin/AdminExpenses';
import { AdminReports } from './components/admin/AdminReports';
import { AdminPrizeWinners } from './components/admin/AdminPrizeWinners';
import { AdminStores } from './components/admin/AdminStores';
import { AdminDataManagement } from './components/admin/AdminDataManagement';
import { AdminCustomers } from './components/admin/AdminCustomers';
import { AdminInvoices } from './components/admin/AdminInvoices';
import { AdminSettings } from './components/admin/AdminSettings';

const MainLayout: React.FC = () => {
  const { currentUser, activeTab } = useApp();
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  if (!currentUser) {
    return <LoginView />;
  }

  const renderActiveView = () => {
    // Regular Sellers (non-Shop-Admin) have access to NewSalePOS (when selling is enabled),
    // Assistant Ranking, Color Settings, and Add Shop Expenses (only when granted by Admin / Shop Admin)
    if (!hasAdminAccess(currentUser)) {
      const canSell = canUserSell(currentUser);
      if (activeTab === 'assistant_ranking') return <SellerAssistantRanking />;
      if (activeTab === 'prize_winners') return <AdminPrizeWinners />;
      if (activeTab === 'settings') return <SellerSettings />;
      if (activeTab === 'expenses' && currentUser.permissions?.canRecordExpenses) {
        return <AdminExpenses />;
      }
      if (!canSell) {
        return currentUser.permissions?.canRecordExpenses ? (
          <AdminExpenses />
        ) : (
          <SellerAssistantRanking />
        );
      }
      return <NewSalePOS />;
    }

    // Shared tabs accessible to admin & shop admin roles
    if (activeTab === 'debts') {
      return <DebtManagement />;
    }
    if (activeTab === 'notifications') {
      return <NotificationCenter />;
    }

    if (currentUser.role === 'SELLER') {
      const shopAdmin = isShopAdmin(currentUser);
      const permissions = getEffectiveSellerPermissions(currentUser);

      switch (activeTab) {
        case 'dashboard':
          return shopAdmin ? <AdminDashboard /> : <SellerDashboard />;
        case 'new_sale':
          return <NewSalePOS />;
        case 'products':
          if (permissions.canEditProducts || permissions.canDeleteProducts) {
            return <AdminProducts />;
          }
          return <SellerProducts />;
        case 'purchases':
          // Sellers can always view/record purchases
          return <AdminPurchases />;
        case 'sales':
          // Allow seller with canEditSales or canDeleteSales to view sales history
          if (permissions.canEditSales || permissions.canDeleteSales) {
            return <AdminSales />;
          }
          return <SellerDashboard />;
        case 'inventory':
          // Only if seller has canManageInventory permission
          if (permissions.canManageInventory) {
            return <AdminInventory />;
          }
          return <SellerDashboard />;
        case 'expenses':
          // Only if seller has canViewExpenses or canRecordExpenses permission
          if (permissions.canViewExpenses || permissions.canRecordExpenses) {
            return <AdminExpenses />;
          }
          return <SellerDashboard />;
        case 'reports':
          // Only if seller has canViewReports permission
          if (permissions.canViewReports) {
            return <AdminReports />;
          }
          return <SellerDashboard />;
        case 'prize_winners':
          if (permissions.canViewReports) {
            return <AdminPrizeWinners />;
          }
          return <SellerDashboard />;
        case 'shops':
          // Only if seller has canManageShops permission
          if (permissions.canManageShops) {
            return <AdminShops />;
          }
          return <SellerDashboard />;
        case 'stores':
          return shopAdmin ? <AdminStores /> : <SellerDashboard />;
        case 'data_management':
          return shopAdmin ? <AdminDataManagement /> : <SellerDashboard />;
        case 'customers':
          return shopAdmin ? <AdminCustomers /> : <NewSalePOS />;
        case 'invoices':
          return shopAdmin ? <AdminInvoices /> : <NewSalePOS />;
        case 'sellers':
          // Only if seller has canManageSellers permission
          if (permissions.canManageSellers) {
            return <AdminSellers />;
          }
          return <SellerDashboard />;
        case 'my_sales':
          return <SellerSales />;
        case 'receipts':
          return <SellerReceipts />;
        case 'assistant_ranking':
          return <SellerAssistantRanking />;
        case 'settings':
          return <SellerSettings />;
        default:
          return <NewSalePOS />;
      }
    }

    // Admin Views
    switch (activeTab) {
      case 'dashboard':
        return <AdminDashboard />;
      case 'new_sale':
        return <NewSalePOS />;
      case 'shops':
        return <AdminShops />;
      case 'stores':
        return <AdminStores />;
      case 'sales':
        return <AdminSales />;
      case 'products':
        return <AdminProducts />;
      case 'inventory':
        return <AdminInventory />;
      case 'sellers':
        return <AdminSellers />;
      case 'purchases':
        return <AdminPurchases />;
      case 'expenses':
        return <AdminExpenses />;
      case 'reports':
        return <AdminReports />;
      case 'prize_winners':
        return <AdminPrizeWinners />;
      case 'data_management':
        return <AdminDataManagement />;
      case 'customers':
        return <AdminCustomers />;
      case 'invoices':
        return <AdminInvoices />;
      case 'settings':
        return <AdminSettings />;
      default:
        return <AdminDashboard />;
    }
  };

  return (
    <div
      id="omnibiz-pos-app"
      className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden select-none font-sans"
    >
      <Header onOpenDrawer={() => setIsMobileDrawerOpen(true)} />
      <div className="flex-1 flex overflow-hidden relative">
        <Sidebar />
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-950 pb-16 lg:pb-0">
          {renderActiveView()}
        </main>
      </div>
      <MobileDrawer isOpen={isMobileDrawerOpen} onClose={() => setIsMobileDrawerOpen(false)} />
      <MobileBottomNav onOpenMenu={() => setIsMobileDrawerOpen(true)} />
      <ReceiptModal />
      <ToastContainer />
    </div>
  );
};

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  return (
    <AppProvider>
      <MainLayout />
      {showSplash && <WelcomeSplash onComplete={() => setShowSplash(false)} />}
    </AppProvider>
  );
}
