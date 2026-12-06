import Head from "next/head";
import DashboardAccess from "../../../components/DashboardAccess";
import Layout from "../../layouts";

export default function ViewerDashboard() {
  return (
    <Layout>
      <Head>
        <title>Viewer Dashboard</title>
      </Head>
      <main className="p-6">
        <DashboardAccess>
          <h1 className="text-2xl font-semibold text-slate-800">Viewer Dashboard</h1>
          <p className="text-slate-500 mt-1">Read-only access to geo-tagging and account data summaries.</p>
        </DashboardAccess>
      </main>
    </Layout>
  );
}

