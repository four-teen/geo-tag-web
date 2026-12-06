import Head from "next/head";
import DashboardAccess from "../../../components/DashboardAccess";
import Layout from "../../layouts";

export default function MunicipalDashboard() {
  return (
    <Layout>
      <Head>
        <title>Municipal Staff Dashboard</title>
      </Head>
      <main className="p-6">
        <DashboardAccess>
          <h1 className="text-2xl font-semibold text-slate-800">Municipal Staff Dashboard</h1>
          <p className="text-slate-500 mt-1">Ayuda dispensing workflow and QR scan operations.</p>
        </DashboardAccess>
      </main>
    </Layout>
  );
}

