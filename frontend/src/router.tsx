import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { RouteMessage } from './components/layout/RouteMessage';
import { GuestRoute, RequireAccess } from './components/layout/RouteAccess';
import { AdminDisputes } from './pages/Admin/AdminDisputes';
import { AdminLayout } from './pages/Admin/AdminLayout';
import { AdminCategories, AdminEquipment, AdminOverview, AdminUsers } from './pages/Admin/AdminManagement';
import { Catalog } from './pages/Catalog';
import { BookingDetailPage } from './pages/BookingDetail/BookingDetail';
import { OwnerRequests } from './pages/Dashboard/OwnerRequests';
import { RenterBookings } from './pages/Dashboard/RenterBookings';
import { EquipmentDetail } from './pages/EquipmentDetail';
import { Login } from './pages/Login';
import { EquipmentEditor } from './pages/MyEquipment/EquipmentEditor';
import { MyEquipment } from './pages/MyEquipment';
import { Register } from './pages/Register';
import { paths } from './routes';

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <Catalog /> },
      { path: paths.equipment, element: <EquipmentDetail /> },
      {
        element: <GuestRoute />,
        children: [{ path: paths.login, element: <Login /> }],
      },
      {
        element: <GuestRoute registration />,
        children: [{ path: paths.register, element: <Register /> }],
      },
      {
        element: <RequireAccess />,
        children: [
          { path: paths.bookings, element: <RenterBookings /> },
          { path: paths.booking, element: <BookingDetailPage /> },
          { path: paths.ownerRequests, element: <OwnerRequests /> },
          { path: paths.ownerEquipment, element: <MyEquipment /> },
          { path: paths.newEquipment, element: <EquipmentEditor /> },
          { path: paths.editEquipment, element: <EquipmentEditor /> },
          {
            path: paths.admin,
            element: <AdminLayout />,
            children: [
              { index: true, element: <AdminOverview /> },
              { path: paths.adminUsers, element: <AdminUsers /> },
              { path: paths.adminCategories, element: <AdminCategories /> },
              { path: paths.adminEquipment, element: <AdminEquipment /> },
              { path: paths.adminDisputes, element: <AdminDisputes /> },
              { path: paths.adminDispute, element: <BookingDetailPage /> },
            ],
          },
        ],
      },
      {
        path: '*',
        element: <RouteMessage title="Страница не найдена" description="Проверьте адрес или вернитесь в каталог." />,
      },
    ],
  },
]);
