import Head from "next/head";
import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Empty, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag } from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import Cookies from "js-cookie";
import { toast } from "react-toastify";
import Layout from "../layouts";
import LocationLoader from "../../components/LocationLoader";
import { Auth } from "../api/auth";
import { deleteAssistance, getAssistance, postAssistance, updateAssistance } from "../api/assistance";
import { canDeleteActions, GEO_PERMISSIONS, hasAnyPermission } from "../../utils/access";
import { extractApiErrorMessage } from "../../utils/api";

export default function AssistancePage() {
  const router = useRouter();
  const canManage = hasAnyPermission([GEO_PERMISSIONS.MANAGE_GEO]);
  const canEdit = hasAnyPermission([GEO_PERMISSIONS.MANAGE_GEO, GEO_PERMISSIONS.EDIT_GEO]);
  const canDelete = canManage && canDeleteActions();
  const [form] = Form.useForm();
  const [records, setRecords] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [editor, setEditor] = useState(null);

  const redirectIfExpired = useCallback((error) => {
    if (error?.response?.status === 401) {
      Cookies.remove("accessToken");
      void router.replace("/");
      return true;
    }
    if (error?.response?.data?.data?.must_change_password) {
      Cookies.set("must_change_password", "1");
      void router.replace("/change-password");
      return true;
    }
    return false;
  }, [router]);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setLoadError("");
    try {
      const { data } = await getAssistance(signal);
      if (!signal?.aborted) setRecords(data.data);
    } catch (error) {
      if (!signal?.aborted && !redirectIfExpired(error)) {
        setLoadError(extractApiErrorMessage(error, "Unable to load assistance types."));
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [redirectIfExpired]);

  useEffect(() => {
    const request = new AbortController();
    Auth("/assistance").then((destination) => {
      if (request.signal.aborted) return;
      if (destination === "/assistance") void load(request.signal);
      else void router.replace(destination);
    });
    return () => request.abort();
  }, [load, router]);

  const openEditor = (record = null) => {
    form.setFieldsValue({
      assistance_name: record?.assistance_name ?? "",
      status: record?.status ?? "ACTIVE",
    });
    setEditor({ record });
  };

  const submit = async (values) => {
    const id = editor?.record?.assistance_id;
    if (saving || (id ? !canEdit : !canManage)) return;
    setSaving(true);
    try {
      if (id) await updateAssistance(id, values);
      else await postAssistance(values);
      toast.success(id ? "Assistance type updated." : "Assistance type added.");
      setEditor(null);
      await load();
    } catch (error) {
      if (!redirectIfExpired(error)) toast.error(extractApiErrorMessage(error, "Unable to save the assistance type."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    if (!canDelete || deleting !== null) return;
    setDeleting(id);
    try {
      await deleteAssistance(id);
      toast.success("Assistance type deleted.");
      await load();
    } catch (error) {
      if (!redirectIfExpired(error)) toast.error(extractApiErrorMessage(error, "Unable to delete the assistance type."));
    } finally {
      setDeleting(null);
    }
  };

  const matches = records.filter((record) => record.assistance_name.toLowerCase().includes(search.trim().toLowerCase()));
  const statusTag = (status) => <Tag color={status === "ACTIVE" ? "green" : "red"}>{status}</Tag>;
  const actions = (record) => (
    <Space wrap>
      <Button icon={<EditOutlined />} disabled={!canEdit} onClick={() => openEditor(record)}>Edit</Button>
      {canDelete && (
        <Popconfirm title="Delete this assistance type?" okText="Delete" okButtonProps={{ danger: true }}
          onConfirm={() => remove(record.assistance_id)}>
          <Button danger icon={<DeleteOutlined />} loading={deleting === record.assistance_id}
            disabled={deleting !== null && deleting !== record.assistance_id}>Delete</Button>
        </Popconfirm>
      )}
    </Space>
  );
  const columns = [
    { title: "Assistance type", dataIndex: "assistance_name", key: "assistance_name" },
    { title: "Status", dataIndex: "status", key: "status", width: 140, render: statusTag },
    { title: "Actions", key: "actions", width: 220, align: "right", render: (_, record) => actions(record) },
  ];

  return (
    <Layout>
      <Head><title>Assistance</title></Head>
      <main className="p-6 space-y-6">
        <h1 className="text-2xl font-semibold text-slate-800">Assistance</h1>
        <section className="bg-white p-6 rounded-lg shadow" aria-label="Assistance reference data">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
            <Input allowClear prefix={<SearchOutlined />} placeholder="Search assistance types" aria-label="Search assistance types"
              className="max-w-sm" value={search} onChange={(event) => setSearch(event.target.value)} />
            <Button type="primary" icon={<PlusOutlined />} disabled={!canManage} onClick={() => openEditor()}>
              Add assistance type
            </Button>
          </div>

          {loading ? <LocationLoader label="Loading assistance types" /> : loadError ? (
            <Alert type="error" showIcon message={loadError} action={<Button onClick={() => void load()}>Retry</Button>} />
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {matches.length ? matches.map((record) => (
                  <article key={record.assistance_id} className="border border-slate-200 rounded-lg p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-semibold text-slate-800 break-words">{record.assistance_name}</h2>
                      {statusTag(record.status)}
                    </div>
                    {actions(record)}
                  </article>
                )) : <Empty description="No assistance types found." />}
              </div>
              <div className="hidden md:block">
                <Table rowKey="assistance_id" columns={columns} dataSource={matches}
                  locale={{ emptyText: "No assistance types found." }} />
              </div>
            </>
          )}
        </section>
      </main>

      <Modal title={editor?.record ? "Edit assistance type" : "Add assistance type"} open={Boolean(editor)} forceRender
        onOk={() => form.submit()} onCancel={() => setEditor(null)} maskClosable={!saving} closable={!saving}
        keyboard={!saving} cancelButtonProps={{ disabled: saving }}
        okButtonProps={{ loading: saving, disabled: editor?.record ? !canEdit : !canManage }}>
        <Form form={form} layout="vertical" onFinish={submit}>
          <Form.Item label="Assistance name" name="assistance_name"
            rules={[{ required: true, whitespace: true, message: "Enter an assistance name." }]}>
            <Input maxLength={150} />
          </Form.Item>
          <Form.Item label="Status" name="status" rules={[{ required: true }]}>
            <Select options={[{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }]} />
          </Form.Item>
        </Form>
      </Modal>
    </Layout>
  );
}
