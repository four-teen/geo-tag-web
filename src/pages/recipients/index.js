import Head from "next/head";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Router, { useRouter } from "next/router";
import Button from "antd/lib/button";
import Card from "antd/lib/card";
import Dropdown from "antd/lib/dropdown";
import Empty from "antd/lib/empty";
import Form from "antd/lib/form";
import Input from "antd/lib/input";
import Modal from "antd/lib/modal";
import Select from "antd/lib/select";
import AuditOutlined from "@ant-design/icons/AuditOutlined";
import DeleteOutlined from "@ant-design/icons/DeleteOutlined";
import DownOutlined from "@ant-design/icons/DownOutlined";
import DownloadOutlined from "@ant-design/icons/DownloadOutlined";
import EditOutlined from "@ant-design/icons/EditOutlined";
import EllipsisOutlined from "@ant-design/icons/EllipsisOutlined";
import EnvironmentOutlined from "@ant-design/icons/EnvironmentOutlined";
import FilterOutlined from "@ant-design/icons/FilterOutlined";
import HomeOutlined from "@ant-design/icons/HomeOutlined";
import IdcardOutlined from "@ant-design/icons/IdcardOutlined";
import MessageOutlined from "@ant-design/icons/MessageOutlined";
import PlusOutlined from "@ant-design/icons/PlusOutlined";
import QrcodeOutlined from "@ant-design/icons/QrcodeOutlined";
import ReloadOutlined from "@ant-design/icons/ReloadOutlined";
import SearchOutlined from "@ant-design/icons/SearchOutlined";
import SettingOutlined from "@ant-design/icons/SettingOutlined";
import TeamOutlined from "@ant-design/icons/TeamOutlined";
import UpOutlined from "@ant-design/icons/UpOutlined";
import UserAddOutlined from "@ant-design/icons/UserAddOutlined";
import { toast } from "react-toastify";
import Cookies from "js-cookie";
import Layout from "../layouts";
import { Auth } from "../api/auth";
import { GetBarangays } from "../api/barangay";
import { GetPuroksByBarangay } from "../api/purok";
import { GetPrecinctsByPurok } from "../api/precinct";
import { GetRecipients, deleteRecipient, getVoterHousehold, updateVoterHousehold, sendVoterSms } from "../api/recipients";
import { GetReligions } from "../api/religion";
import { GetTribes } from "../api/tribe";
import { canDeleteActions, GEO_PERMISSIONS, hasAnyPermission } from "../../utils/access";
import { extractApiErrorMessage } from "../../utils/api";
import { displayValue, fmtDate, fullName, storedImageUrl, toProperText, toUpperText, voterInitials } from "../../utils/voterDisplay";
import { logStaffAction } from "../../utils/activity";
import {
  HOUSEHOLD_RELATIONSHIP_OPTIONS,
  OTHER_RELATIONSHIP,
  RELATIONSHIP_MAX_LENGTH,
  RELATIONSHIP_REQUIRED_MESSAGE,
  UNSPECIFIED_RELATIONSHIP,
  householdRelationshipDraft,
  householdRelationshipLabel,
} from "../../utils/householdRelationships";
import { fmtDateTime, formatCoordinate, formatLocationAccuracy, isActive, NONE_OPTION_VALUE, toAssignedLocationId, toFilterLocationId, voterMapUrl } from "../../utils/voterRegistry";
import LocationLoader from "../../components/LocationLoader";
import DeceasedTag from "../../components/DeceasedTag";

const QRCode = dynamic(() => import(/* webpackChunkName: "voter-qr" */ "react-qr-code"), {
  ssr: false,
  loading: () => <LocationLoader inline label="Loading voter QR code" />,
});

const MemberAssistanceHistory = dynamic(() => import("../../components/MemberAssistanceHistory"), {
  ssr: false,
  loading: () => <LocationLoader inline label="Loading assistance history" />,
});

const VoterEditor = dynamic(() => import(/* webpackChunkName: "voter-editor" */ "../../components/VoterEditor"), {
  ssr: false,
  loading: () => (
    <div className="route-loading route-loading--indicator">
      <LocationLoader inline label="Loading voter editor" />
    </div>
  ),
});

const HouseholdDetailsModal = dynamic(() => import("../../components/HouseholdDetailsModal"), {
  ssr: false,
  loading: () => (
    <div className="route-loading route-loading--indicator">
      <LocationLoader inline label="Opening household" />
    </div>
  ),
});

const PAGE_SIZE = 20;
const SMS_ENABLED = true;
const BLANK_OPTION = { value: NONE_OPTION_VALUE, label: "Blank" };

const hasLocationLabel = (value) => {
  const normalized = String(value ?? "").trim();
  return normalized !== "" && !/^-?\d+$/.test(normalized);
};

const statusLabel = (v) => (isActive(v) ? "KAPAMILYA" : "NON KAPAMILYA");
const voterQrValue = (record, barangay, purok) => [
  "MUNICIPAL VOTER REGISTRY",
  `Record ID: ${String(record?.recipient_id || "").padStart(6, "0")}`,
  `Name: ${fullName(record)}`,
  `Voter ID: ${displayValue(toUpperText(record?.voters_id_number), "Not assigned")}`,
  `Precinct: ${displayValue(toUpperText(record?.precinct_no), "Unassigned")}`,
  `Barangay: ${displayValue(toUpperText(barangay))}`,
  `Purok/Sitio: ${displayValue(toUpperText(purok))}`,
  `Birthdate: ${displayValue(fmtDate(record?.birthdate))}`,
  `Sex: ${displayValue(toProperText(record?.sex))}`,
].join("\n");

const imageUrl = (r) => storedImageUrl(r, "profile_picture");
const houseImageUrl = (r) => storedImageUrl(r, "house_picture");
const sortToApi = (opt) => {
  if (opt === "barangay_asc") return { sort_by: "barangay", sort_dir: "asc" };
  if (opt === "purok_asc") return { sort_by: "purok", sort_dir: "asc" };
  if (opt === "precinct_asc") return { sort_by: "precinct_no", sort_dir: "asc" };
  return { sort_by: "updated_at", sort_dir: "desc" };
};

export default function VotersPage() {
  const { pathname } = useRouter();
  const [ready, setReady] = useState(false);
  const [smsForm] = Form.useForm();
  const [confirmModal, confirmContextHolder] = Modal.useModal();
  const canManageGeo = ready && hasAnyPermission([GEO_PERMISSIONS.MANAGE_GEO]);
  const canEditGeo = ready && hasAnyPermission([GEO_PERMISSIONS.MANAGE_GEO, GEO_PERMISSIONS.EDIT_GEO]);
  const canDeleteGeo = canManageGeo && canDeleteActions();

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(null);
  const [initialRequestFinished, setInitialRequestFinished] = useState(false);
  const [deletingId, setDeletingId] = useState(0);
  const [sendingSms, setSendingSms] = useState(false);

  const [voters, setVoters] = useState([]);
  const [barangays, setBarangays] = useState([]);
  const [religions, setReligions] = useState([]);
  const [tribes, setTribes] = useState([]);
  const [filterPuroks, setFilterPuroks] = useState([]);
  const [filterPrecincts, setFilterPrecincts] = useState([]);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [barangayId, setBarangayId] = useState();
  const [purokId, setPurokId] = useState();
  const [precinctNo, setPrecinctNo] = useState();
  const [sortOpt, setSortOpt] = useState("updated_desc");
  const [filteredCount, setFilteredCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [registryResolved, setRegistryResolved] = useState(false);
  const [registryLoadError, setRegistryLoadError] = useState("");
  const [loadMoreError, setLoadMoreError] = useState("");

  const [editor, setEditor] = useState(null);
  const [smsModalOpen, setSmsModalOpen] = useState(false);
  const [smsVoter, setSmsVoter] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [households, setHouseholds] = useState({});
  const [legacyLocations, setLegacyLocations] = useState({});
  const [householdErrors, setHouseholdErrors] = useState({});
  const [loadedHouseholds, setLoadedHouseholds] = useState({});
  const [loadingHouseholds, setLoadingHouseholds] = useState({});
  const [householdPreview, setHouseholdPreview] = useState(null);
  const [householdModalOpen, setHouseholdModalOpen] = useState(false);
  const [householdVoter, setHouseholdVoter] = useState(null);
  const [householdMembers, setHouseholdMembers] = useState([]);
  const [validateHouseholdRelationships, setValidateHouseholdRelationships] = useState(false);
  const [householdCandidates, setHouseholdCandidates] = useState([]);
  const [savingHousehold, setSavingHousehold] = useState(false);

  const sentinelRef = useRef(null);
  const listRequest = useRef(null);
  const barangaysLoaded = useRef(false);
  const formOptionsRequest = useRef(null);
  const pendingHouseholdRemoval = useRef(null);

  useEffect(() => () => pendingHouseholdRemoval.current?.abort(), []);

  const selectedBarangayFilterId = useMemo(() => toFilterLocationId(barangayId), [barangayId]);
  const selectedPurokFilterId = useMemo(() => toFilterLocationId(purokId), [purokId]);
  const sortApi = useMemo(() => sortToApi(sortOpt), [sortOpt]);
  const hasActiveFilters = useMemo(() => (
    search.trim() !== ""
    || barangayId !== undefined
    || purokId !== undefined
    || precinctNo !== undefined
    || sortOpt !== "updated_desc"
  ), [barangayId, precinctNo, purokId, search, sortOpt]);
  const barangayOptions = useMemo(
    () => [{ value: NONE_OPTION_VALUE, label: "Un Assigned" }, ...barangays.map((x) => ({ value: x.barangay_id, label: x.barangay_name }))],
    [barangays],
  );
  const purokOptions = useMemo(
    () => [{ value: NONE_OPTION_VALUE, label: "Un Assigned" }, ...filterPuroks.map((x) => ({ value: x.purok_id, label: x.purok_name }))],
    [filterPuroks],
  );
  const religionOptions = useMemo(
    () => [
      BLANK_OPTION,
      ...religions.map((x) => ({
        value: x.religion_name,
        label: x.status === "INACTIVE" ? `${x.religion_name} (Inactive)` : x.religion_name,
      })),
    ],
    [religions],
  );
  const tribeOptions = useMemo(
    () => [
      BLANK_OPTION,
      ...tribes.map((x) => ({
        value: x.tribe_id,
        label: x.status === "INACTIVE" ? `${x.tribe_name} (Inactive)` : x.tribe_name,
      })),
    ],
    [tribes],
  );
  const barangayNameById = useMemo(
    () => new Map(barangays.map((x) => [Number(x.barangay_id), x.barangay_name])),
    [barangays],
  );

  const getBarangayLabel = useCallback((record) => {
    if (hasLocationLabel(record?.barangay_name)) return String(record.barangay_name).trim();
    if (hasLocationLabel(record?.barangay)) return String(record.barangay).trim();

    const id = toAssignedLocationId(record?.barangay_id, record?.barangay);
    if (id) return barangayNameById.get(id) || `Barangay #${id}`;

    return "Un Assigned";
  }, [barangayNameById]);

  const getPurokLabel = useCallback((record) => {
    if (hasLocationLabel(record?.purok_name)) return String(record.purok_name).trim();
    if (hasLocationLabel(record?.purok)) return String(record.purok).trim();

    const id = toAssignedLocationId(record?.purok_id, record?.purok);
    if (id) return `Purok #${id}`;

    return "Un Assigned";
  }, []);

  const clearRegistryFilters = () => {
    setSearch("");
    setBarangayId(undefined);
    setPurokId(undefined);
    setPrecinctNo(undefined);
    setSortOpt("updated_desc");
    setFilterPuroks([]);
    setFilterPrecincts([]);
  };

  const unauthorized = useCallback((error) => {
    if (error?.response?.status === 401) {
      Cookies.remove("accessToken");
      Router.replace("/");
      return true;
    }
    return false;
  }, []);

  const loadBarangays = useCallback(async () => {
    try {
      const res = await GetBarangays();
      setBarangays(Array.isArray(res?.data?.data) ? res.data.data : []);
      barangaysLoaded.current = true;
    } catch (e) {
      setBarangays([]);
      if (!unauthorized(e)) toast.error(extractApiErrorMessage(e, "Failed to load barangays."));
    }
  }, [unauthorized]);

  const loadReligions = useCallback(async () => {
    try {
      const res = await GetReligions();
      setReligions(Array.isArray(res?.data?.data) ? res.data.data : []);
      return true;
    } catch (e) {
      setReligions([]);
      if (!unauthorized(e)) toast.error(extractApiErrorMessage(e, "Failed to load religions."));
      return false;
    }
  }, [unauthorized]);

  const loadTribes = useCallback(async () => {
    try {
      const res = await GetTribes();
      setTribes(Array.isArray(res?.data?.data) ? res.data.data : []);
      return true;
    } catch (e) {
      setTribes([]);
      if (!unauthorized(e)) toast.error(extractApiErrorMessage(e, "Failed to load tribes."));
      return false;
    }
  }, [unauthorized]);

  const loadPuroks = useCallback(async (id) => {
    if (!id) {
      setFilterPuroks([]);
      return [];
    }
    try {
      const res = await GetPuroksByBarangay(id);
      const rows = Array.isArray(res?.data?.data) ? res.data.data : [];
      setFilterPuroks(rows);
      return rows;
    } catch (e) {
      setFilterPuroks([]);
      setFilterPrecincts([]);
      if (!unauthorized(e)) toast.error(extractApiErrorMessage(e, "Failed to load puroks."));
      return [];
    }
  }, [unauthorized]);

  const loadPrecincts = useCallback(async (id) => {
    if (!id) {
      setFilterPrecincts([]);
      return [];
    }
    try {
      const res = await GetPrecinctsByPurok(id);
      const rows = Array.isArray(res?.data?.data) ? res.data.data : [];
      setFilterPrecincts(rows);
      return rows;
    } catch (e) {
      if (!unauthorized(e)) toast.error(extractApiErrorMessage(e, "Failed to load precincts."));
      setFilterPrecincts([]);
      return [];
    }
  }, [unauthorized]);

  const fetchPage = useCallback(async (nextPage = 1, append = false) => {
    if (append && listRequest.current) return;
    listRequest.current?.abort();
    const request = new AbortController();
    listRequest.current = request;
    const includeBarangays = !append && !barangaysLoaded.current;
    setLoadingProgress(null);
    setLoadMoreError("");
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setLoadingMore(false);
      setRegistryResolved(false);
      setRegistryLoadError("");
    }
    try {
      const res = await GetRecipients({
        view: "registry",
        include_barangays: includeBarangays ? 1 : undefined,
        page: nextPage,
        per_page: PAGE_SIZE,
        search: debouncedSearch.trim() || undefined,
        barangay_id: selectedBarangayFilterId,
        purok_id: selectedPurokFilterId,
        precinct_no: precinctNo || undefined,
        sort_by: sortApi.sort_by,
        sort_dir: sortApi.sort_dir,
      }, {
        signal: request.signal,
        onProgress: (progress) => {
          if (!request.signal.aborted) setLoadingProgress(progress);
        },
      });
      if (request.signal.aborted) return;
      const rows = Array.isArray(res?.data?.data) ? res.data.data : [];
      const meta = res?.data?.pagination || {};
      const counts = res?.data?.counts || {};
      const cp = Number(meta.current_page || nextPage);
      const lp = Number(meta.last_page || 1);
      const filtered = Number(counts.filtered ?? meta.total ?? rows.length ?? 0);
      const total = Number(counts.total ?? filtered);
      setVoters((prev) => (append ? Array.from(new Map([...prev, ...rows].map((x) => [Number(x.recipient_id), x])).values()) : rows));
      setFilteredCount(filtered);
      setTotalCount(total);
      setPage(cp);
      setHasMore(cp < lp);
      if (includeBarangays) {
        if (Array.isArray(res?.data?.barangays)) {
          setBarangays(res.data.barangays);
          barangaysLoaded.current = true;
        } else {
          void loadBarangays();
        }
      }
      if (!append) setRegistryResolved(true);
    } catch (e) {
      if (request.signal.aborted) return;
      const message = e?.code === "ECONNABORTED"
        ? "The voter list took too long to respond."
        : extractApiErrorMessage(e, append ? "Failed to load more voter records." : "Failed to load the voter masterlist.");
      if (append) {
        setLoadMoreError(message);
      } else {
        setVoters([]);
        setFilteredCount(0);
        setTotalCount(0);
        setPage(0);
        setHasMore(false);
        setRegistryResolved(false);
        setRegistryLoadError(message);
      }
      unauthorized(e);
    } finally {
      if (listRequest.current === request) {
        listRequest.current = null;
        if (!request.signal.aborted) {
          if (append) {
            setLoadingMore(false);
          } else {
            setInitialRequestFinished(true);
            setLoading(false);
          }
        }
      }
    }
  }, [debouncedSearch, loadBarangays, precinctNo, selectedBarangayFilterId, selectedPurokFilterId, sortApi, unauthorized]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (pathname === "/recipients") {
      Router.replace("/voters");
      return;
    }

    let mounted = true;
    (async () => {
      const auth = await Auth(pathname);
      if (!mounted) return;
      if (auth !== pathname) {
        Router.replace(auth);
        return;
      }
      setReady(true);
    })();
    return () => { mounted = false; };
  }, [pathname]);

  useEffect(() => {
    if (!ready) return;
    setExpanded({});
    setPage(0);
    setHasMore(false);
    fetchPage(1, false);
    return () => listRequest.current?.abort();
  }, [ready, fetchPage]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !ready || !hasMore || loading || loadingMore || loadMoreError) return undefined;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) fetchPage(page + 1, true);
    }, { rootMargin: "320px 0px", threshold: 0.01 });
    obs.observe(node);
    return () => obs.disconnect();
  }, [ready, hasMore, loading, loadingMore, loadMoreError, page, fetchPage]);

  const loadFormOptions = () => {
    if (!formOptionsRequest.current) {
      formOptionsRequest.current = Promise.all([loadReligions(), loadTribes()]).then((loaded) => {
        if (loaded.includes(false)) formOptionsRequest.current = null;
      });
    }
  };

  const openCreate = () => {
    loadFormOptions();
    setEditor({ record: null, open: true });
    logStaffAction("OPEN_CREATE_VOTER_FORM");
  };

  const openEdit = (record) => {
    loadFormOptions();
    setEditor({ record, open: true });
    logStaffAction("OPEN_VOTER_EDIT", { entityId: record.recipient_id });
  };

  const closeEditor = () => setEditor((current) => current && { ...current, open: false });

  const openSmsComposer = (record) => {
    if (!String(record?.phone_number || "").trim()) {
      toast.warning("Add a phone number to this voter before sending an SMS.");
      return;
    }

    setSmsVoter(record);
    smsForm.resetFields();
    setSmsModalOpen(true);
  };

  const closeSmsComposer = () => {
    if (sendingSms) return;
    setSmsModalOpen(false);
    setSmsVoter(null);
    smsForm.resetFields();
  };

  const submitSms = async ({ message }) => {
    if (!smsVoter?.recipient_id) return;

    try {
      setSendingSms(true);
      await sendVoterSms(smsVoter.recipient_id, String(message || "").trim());
      toast.success(`SMS sent to ${fullName(smsVoter)}.`);
      setSmsModalOpen(false);
      setSmsVoter(null);
      smsForm.resetFields();
    } catch (error) {
      if (!unauthorized(error)) toast.error(extractApiErrorMessage(error, "Sending SMS failed."));
    } finally {
      setSendingSms(false);
    }
  };

  const remove = async (id) => {
    try {
      setDeletingId(id);
      await deleteRecipient(id);
      toast.success("Voter deleted.");
      await fetchPage(1, false);
    } catch (e) {
      if (!unauthorized(e)) toast.error(extractApiErrorMessage(e, "Deleting voter failed."));
    } finally {
      setDeletingId(0);
    }
  };

  const loadHousehold = useCallback(async (id) => {
    setLoadingHouseholds((current) => ({ ...current, [id]: true }));
    setHouseholdErrors((current) => ({ ...current, [id]: false }));
    try {
      const response = await getVoterHousehold(id);
      const household = response?.data?.data || null;
      setHouseholds((current) => ({ ...current, [id]: household }));
      setLegacyLocations((current) => ({ ...current, [id]: response?.data?.legacy_location || null }));
      setLoadedHouseholds((current) => ({ ...current, [id]: true }));
      return household;
    } catch (error) {
      if (!unauthorized(error)) setHouseholdErrors((current) => ({ ...current, [id]: true }));
      return null;
    } finally {
      setLoadingHouseholds((current) => ({ ...current, [id]: false }));
    }
  }, [unauthorized]);

  const toggleVoterDetails = async (record) => {
    const isOpening = !expanded[record.recipient_id];
    setExpanded((current) => ({ ...current, [record.recipient_id]: isOpening }));
    if (isOpening) {
      logStaffAction("VIEW_VOTER_DETAILS", { entityId: record.recipient_id });
    }
    if (isOpening && !loadedHouseholds[record.recipient_id]) {
      await loadHousehold(record.recipient_id);
    }
  };

  const updateHouseholdResidence = (householdId, location) => {
    setHouseholds((current) => Object.fromEntries(Object.entries(current).map(([recipientId, household]) => [
      recipientId,
      Number(household?.household_id) === Number(householdId) ? { ...household, location } : household,
    ])));
  };

  const openHouseholdManager = async (record) => {
    const household = loadedHouseholds[record.recipient_id]
      ? households[record.recipient_id]
      : await loadHousehold(record.recipient_id);
    const members = household?.members?.length
      ? household.members
      : [{ ...record, relationship_to_head: "Household head", is_head: true }];

    setHouseholdVoter(record);
    setHouseholdMembers(members.map((member) => ({
      ...member,
      ...householdRelationshipDraft(member.relationship_to_head),
    })));
    setValidateHouseholdRelationships(false);
    setHouseholdCandidates([]);
    setHouseholdModalOpen(true);
    logStaffAction("OPEN_HOUSEHOLD_MANAGER", { entityId: record.recipient_id });
  };

  const searchHouseholdVoters = async (value) => {
    const keyword = String(value || "").trim();
    if (keyword.length < 2) {
      setHouseholdCandidates([]);
      return;
    }

    try {
      const response = await GetRecipients({ view: "registry", search: keyword, page: 1, per_page: 20 });
      const memberIds = new Set(householdMembers.map((member) => Number(member.recipient_id)));
      const candidates = (response?.data?.data || []).filter((candidate) => !memberIds.has(Number(candidate.recipient_id)));
      setHouseholdCandidates(candidates);
    } catch (error) {
      if (!unauthorized(error)) toast.error(extractApiErrorMessage(error, "Failed to search voter records."));
    }
  };

  const addHouseholdMember = (recipientId) => {
    const candidate = householdCandidates.find((item) => Number(item.recipient_id) === Number(recipientId));
    if (!candidate) return;
    setHouseholdMembers((current) => [...current, {
      ...candidate,
      ...householdRelationshipDraft("Relative"),
      is_head: false,
    }]);
    setHouseholdCandidates([]);
  };

  const updateHouseholdRelationship = (recipientId, relationship) => {
    setHouseholdMembers((current) => current.map((member) => (
      Number(member.recipient_id) === Number(recipientId) ? { ...member, ...relationship } : member
    )));
  };

  const removeHouseholdMember = async (member) => {
    if (savingHousehold || pendingHouseholdRemoval.current) return;
    const request = new AbortController();
    pendingHouseholdRemoval.current = request;

    try {
      const { default: Swal } = await import("sweetalert2");
      if (request.signal.aborted) return;
      request.signal.addEventListener("abort", () => Swal.close(), { once: true });

      const { isConfirmed } = await Swal.fire({
        titleText: "Remove household member?",
        text: `${fullName(member)} will be removed from this household when you save.`,
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Remove member",
        confirmButtonColor: "#b42318",
        focusCancel: true,
        keydownListenerCapture: true,
      });
      if (isConfirmed && !request.signal.aborted) {
        const recipientId = Number(member.recipient_id);
        setHouseholdMembers((current) => current.filter((entry) => Number(entry.recipient_id) !== recipientId));
      }
    } catch {
      if (!request.signal.aborted) toast.error("Could not open the removal confirmation. Try again.");
    } finally {
      pendingHouseholdRemoval.current = null;
    }
  };

  const changeHouseholdHead = (recipientId) => {
    if (pendingHouseholdRemoval.current) return;
    setHouseholdMembers((current) => current.map((member) => {
      const isHead = member.recipient_id === recipientId;
      return {
        ...member,
        is_head: isHead,
        ...householdRelationshipDraft(isHead ? "Household head" : UNSPECIFIED_RELATIONSHIP),
      };
    }));
  };

  const saveHousehold = async () => {
    if (!householdVoter || savingHousehold || pendingHouseholdRemoval.current) return;
    const incomplete = householdMembers.find((member) => !member.is_head
      && member.relationshipChoice === OTHER_RELATIONSHIP && !member.relationshipDetail.trim());
    if (incomplete) {
      setValidateHouseholdRelationships(true);
      document.getElementById("household-relationship-" + incomplete.recipient_id)?.focus();
      return;
    }

    try {
      setSavingHousehold(true);
      const response = await updateVoterHousehold(householdVoter.recipient_id, householdMembers.map((member) => ({
        recipient_id: member.recipient_id,
        relationship_to_head: householdRelationshipLabel(member.relationshipChoice, member.relationshipDetail),
      })), householdMembers.find((member) => member.is_head)?.recipient_id);
      const household = response?.data?.data || null;
      const previousMembers = households[householdVoter.recipient_id]?.members || [];
      const affectedIds = new Set([
        ...previousMembers.map((member) => Number(member.recipient_id)),
        ...householdMembers.map((member) => Number(member.recipient_id)),
        ...(household?.members || []).map((member) => Number(member.recipient_id)),
      ]);

      setHouseholds((current) => {
        const next = { ...current };
        affectedIds.forEach((id) => {
          next[id] = household?.members?.some((member) => Number(member.recipient_id) === id) ? household : null;
        });
        return next;
      });
      setLoadedHouseholds((current) => {
        const next = { ...current };
        affectedIds.forEach((id) => { next[id] = true; });
        return next;
      });
      setLegacyLocations((current) => {
        const next = { ...current };
        affectedIds.forEach((id) => { next[id] = null; });
        return next;
      });
      setHouseholdModalOpen(false);
      toast.success("Household updated.");
    } catch (error) {
      if (!unauthorized(error)) toast.error(extractApiErrorMessage(error, "Saving household failed."));
    } finally {
      setSavingHousehold(false);
    }
  };

  const downloadVoterQr = (record) => {
    const qrElement = document.getElementById(`voter-qr-${record.recipient_id}`);
    if (!qrElement) {
      toast.error("The voter QR code is not ready yet.");
      return;
    }

    const rawSvg = new XMLSerializer().serializeToString(qrElement);
    const serialized = rawSvg.includes("xmlns=")
      ? rawSvg
      : rawSvg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const objectUrl = URL.createObjectURL(svgBlob);
    const qrImage = new Image();

    qrImage.onload = () => {
      const size = 640;
      const padding = 48;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d");

      if (!context) {
        URL.revokeObjectURL(objectUrl);
        toast.error("Unable to prepare the voter QR download.");
        return;
      }

      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, size, size);
      context.imageSmoothingEnabled = false;
      context.drawImage(qrImage, padding, padding, size - (padding * 2), size - (padding * 2));
      URL.revokeObjectURL(objectUrl);

      const safeName = fullName(record).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
      const link = document.createElement("a");
      link.download = `voter-qr-${record.recipient_id}-${safeName || "record"}.png`;
      link.href = canvas.toDataURL("image/png");
      document.body.appendChild(link);
      link.click();
      link.remove();
      logStaffAction("DOWNLOAD_VOTER_QR", { entityId: record.recipient_id });
    };

    qrImage.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      toast.error("Unable to prepare the voter QR download.");
    };
    qrImage.src = objectUrl;
  };

  return (
    <Layout>
      <Head><title>Voters</title></Head>
      <main className="voter-registry-page">
        <section className="voter-registry-hero">
          <div className="voter-registry-brand">
            <div className="voter-registry-emblem"><AuditOutlined /></div>
            <div>
              <p className="voter-registry-eyebrow">Municipal voter information system</p>
              <h1>Voter Registry</h1>
              <p className="voter-registry-subtitle">Search and manage the official barangay, purok, and precinct masterlist.</p>
            </div>
          </div>
          <div className="voter-registry-hero-actions">
            {initialRequestFinished ? (
              <div className="voter-registry-count">
                <span>{registryResolved ? "Matching records" : "Masterlist status"}</span>
                <strong>{registryLoadError ? "Needs retry" : registryResolved ? filteredCount.toLocaleString() : "Loading..."}</strong>
                <small>
                  {registryLoadError
                    ? "The record count is not available yet"
                    : registryResolved
                      ? "of " + totalCount.toLocaleString() + " registered voters"
                      : "Checking registered voter records"}
                </small>
              </div>
            ) : null}
            {canManageGeo ? (
              <Button className="voter-registry-add" type="primary" size="large" icon={<PlusOutlined />} onClick={openCreate}>Add voter</Button>
            ) : null}
          </div>
        </section>

        {initialRequestFinished ? (
          <>
            <section className="voter-registry-toolbar" aria-label="Voter registry filters">
              <div className="voter-registry-toolbar-heading">
                <div>
                  <FilterOutlined />
                  <strong>Registry filters</strong>
                  <span>Refine records by identity or election location</span>
                </div>
                {hasActiveFilters ? <Button type="link" onClick={clearRegistryFilters}>Clear all filters</Button> : null}
              </div>
              <div className="voter-registry-filter-grid">
                <div className="voter-registry-filter voter-registry-filter--search">
                  <span>Voter search</span>
                  <Input size="large" allowClear prefix={<SearchOutlined />} placeholder="Search by voter name or ID" aria-label="Search voters" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <div className="voter-registry-filter">
                  <span>Barangay</span>
                  <Select
                    size="large"
                    allowClear
                    showSearch
                    aria-label="Filter by barangay"
                    placeholder="All barangays"
                    options={barangayOptions}
                    optionFilterProp="label"
                    value={barangayId}
                    onChange={async (v) => {
                      setBarangayId(v);
                      setPurokId(undefined);
                      setPrecinctNo(undefined);
                      setFilterPrecincts([]);
                      if (!v || v === NONE_OPTION_VALUE) {
                        setFilterPuroks([]);
                        return;
                      }
                      await loadPuroks(v);
                    }}
                  />
                </div>
                <div className="voter-registry-filter">
                  <span>Purok</span>
                  <Select
                    size="large"
                    allowClear
                    showSearch
                    aria-label="Filter by purok"
                    placeholder="All puroks"
                    options={purokOptions}
                    optionFilterProp="label"
                    value={purokId}
                    disabled={!barangayId || barangayId === NONE_OPTION_VALUE}
                    onChange={async (v) => {
                      setPurokId(v);
                      setPrecinctNo(undefined);
                      if (!v || v === NONE_OPTION_VALUE) {
                        setFilterPrecincts([]);
                        return;
                      }
                      await loadPrecincts(v);
                    }}
                  />
                </div>
                <div className="voter-registry-filter">
                  <span>Precinct</span>
                  <Select size="large" allowClear showSearch aria-label="Filter by precinct" placeholder="All precincts" options={filterPrecincts.map((x) => ({ value: x.precinct_name, label: x.precinct_name }))} optionFilterProp="label" value={precinctNo} disabled={!purokId || purokId === NONE_OPTION_VALUE} onChange={setPrecinctNo} />
                </div>
                <div className="voter-registry-filter">
                  <span>Sort order</span>
                  <Select size="large" aria-label="Sort voter records" value={sortOpt} onChange={setSortOpt} options={[{ value: "updated_desc", label: "Recently updated" }, { value: "barangay_asc", label: "Barangay A-Z" }, { value: "purok_asc", label: "Purok A-Z" }, { value: "precinct_asc", label: "Precinct A-Z" }]} />
                </div>
              </div>
            </section>

            <div className="voter-registry-results-heading">
              <div><AuditOutlined /><span>Masterlist records</span></div>
              <p>
                {registryLoadError
                  ? "Masterlist loading was interrupted"
                  : registryResolved
                    ? voters.length.toLocaleString() + " loaded · " + filteredCount.toLocaleString() + " matching"
                    : "Checking available voter records..."}
              </p>
            </div>
          </>
        ) : null}

        {registryLoadError && !loading ? (
          <Card className="voter-registry-load-error">
            <div>
              <strong>We could not finish loading the voter masterlist.</strong>
              <span role="alert">{registryLoadError}</span>
            </div>
            <Button type="primary" icon={<ReloadOutlined />} onClick={() => fetchPage(1, false)}>
              Try loading again
            </Button>
          </Card>
        ) : !ready || loading || !registryResolved ? (
          <LocationLoader progress={loadingProgress} label="Loading voter records" />
        ) : voters.length === 0 ? (
          <Card className="voter-registry-empty"><Empty description="No voter records match the current filters." /></Card>
        ) : (
          <section className="voter-registry-list" aria-label="Voter masterlist records">
            {voters.map((r) => {
              const detailsExpanded = expanded[r.recipient_id];
              const open = detailsExpanded === true;
              const detailsId = `voter-details-${r.recipient_id}`;
              const active = isActive(r?.status);
              const precinct = toUpperText(r?.precinct_no) || "UNASSIGNED";
              const barangayLabel = getBarangayLabel(r);
              const purokLabel = getPurokLabel(r);
              const portrait = imageUrl(r);
              const housePhoto = houseImageUrl(r);
              const household = households[r.recipient_id];
              const householdFailed = householdErrors[r.recipient_id];
              const householdLoading = !householdFailed && (loadingHouseholds[r.recipient_id] || !loadedHouseholds[r.recipient_id]);
              const residence = household ? household.location : legacyLocations[r.recipient_id];
              const residenceMapUrl = voterMapUrl(residence?.latitude, residence?.longitude);
              const canOpenHouseholdManager = canEditGeo && !householdLoading && !householdFailed &&
                (!household || Number(household.household_head_recipient_id) === Number(r.recipient_id));
              const hasPhoneNumber = Boolean(String(r?.phone_number || "").trim());
              const actions = [
                {
                  key: "sms",
                  label: "Send SMS",
                  icon: <MessageOutlined />,
                  disabled: !SMS_ENABLED || !canEditGeo || !hasPhoneNumber,
                  title: !SMS_ENABLED
                    ? "SMS service is temporarily unavailable."
                    : hasPhoneNumber ? "Send an individual SMS" : "This voter has no phone number.",
                  onClick: () => openSmsComposer(r),
                },
                {
                  key: "edit",
                  label: "Edit",
                  icon: <EditOutlined />,
                  disabled: !canEditGeo,
                  onClick: () => openEdit(r),
                },
              ];
              if (canDeleteGeo) {
                actions.push({
                  key: "delete",
                  label: "Delete",
                  icon: <DeleteOutlined />,
                  danger: true,
                  disabled: deletingId === r.recipient_id,
                  onClick: () => confirmModal.confirm({
                    title: "Delete this voter?",
                    content: "This action cannot be undone.",
                    okText: "Delete",
                    okButtonProps: { danger: true },
                    autoFocusButton: "cancel",
                    onOk: () => remove(r.recipient_id),
                  }),
                });
              }
              return (
                <article className={`voter-record${open ? " voter-record--expanded" : ""}`} key={r.recipient_id}>
                  <div className="voter-record-accent" />
                  <header className="voter-record-header">
                    <div className="voter-record-identity">
                      {portrait ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={portrait} alt={fullName(r)} className="voter-record-portrait" loading="lazy" decoding="async" />
                      ) : (
                        <div className="voter-record-portrait voter-record-portrait--initials" aria-hidden="true">{voterInitials(r)}</div>
                      )}
                      <div className="voter-record-name-block">
                        <div className="voter-record-meta-line">
                          <span>Voter record #{String(r.recipient_id).padStart(6, "0")}</span>
                          <span className={`voter-record-status ${active ? "voter-record-status--active" : "voter-record-status--inactive"}`}>{statusLabel(r?.status)}</span>
                          <DeceasedTag isDeceased={r.is_deceased} />
                        </div>
                        <h2>{fullName(r)}</h2>
                        <p><IdcardOutlined /> Voter ID: <strong>{displayValue(toUpperText(r?.voters_id_number), "Not assigned")}</strong></p>
                      </div>
                    </div>
                    <div className="voter-record-actions">
                      <Button
                        aria-expanded={open}
                        aria-controls={detailsId}
                        icon={open ? <UpOutlined /> : <DownOutlined />}
                        onClick={() => toggleVoterDetails(r)}
                      >
                        {open ? "Less details" : "View details"}
                      </Button>
                      <Dropdown menu={{ items: actions }} trigger={["click"]} placement="bottomRight">
                        <Button
                          aria-label={`More actions for ${fullName(r)}`}
                          aria-haspopup="menu"
                          icon={<EllipsisOutlined />}
                        />
                      </Dropdown>
                    </div>
                  </header>

                  <div className="voter-record-primary">
                    <dl className="voter-record-facts">
                      <div className="voter-record-fact--precinct"><dt>Assigned precinct</dt><dd>{precinct}</dd></div>
                      <div><dt>Barangay</dt><dd>{displayValue(toUpperText(barangayLabel))}</dd></div>
                      <div><dt>Purok / Sitio</dt><dd>{displayValue(toUpperText(purokLabel))}</dd></div>
                      <div><dt>Date of birth</dt><dd>{displayValue(fmtDate(r?.birthdate))}</dd></div>
                      <div><dt>Sex</dt><dd>{displayValue(toProperText(r?.sex))}</dd></div>
                    </dl>
                  </div>

                  <div
                    id={detailsId}
                    className="voter-record-details-panel"
                    aria-hidden={!open}
                    inert={open ? undefined : ""}
                  >
                    <div className="voter-record-details-clip">
                      {detailsExpanded !== undefined ? (
                        <section className="voter-record-details" aria-label={`Supplementary information for ${fullName(r)}`}>
                          <div className="voter-record-details-content">
                            <div>
                              <div className="voter-record-details-heading">
                                <h3>Supplementary voter information</h3>
                                <span>Demographic and contact details</span>
                              </div>
                              <dl>
                                <div><dt>Marital status</dt><dd>{displayValue(toProperText(r?.marital_status))}</dd></div>
                                <div><dt>Occupation</dt><dd>{displayValue(toProperText(r?.occupation))}</dd></div>
                                <div><dt>Phone number</dt><dd>{displayValue(r?.phone_number)}</dd></div>
                                <div><dt>Religion</dt><dd>{displayValue(toProperText(r?.religion))}</dd></div>
                                <div><dt>Tribe</dt><dd>{displayValue(toProperText(r?.tribe_name || r?.tribe))}</dd></div>
                                <div><dt>Created</dt><dd>{displayValue(fmtDateTime(r?.created_at))}</dd></div>
                                <div><dt>Last updated</dt><dd>{displayValue(fmtDateTime(r?.updated_at))}</dd></div>
                              </dl>
                              <section className="voter-household" aria-label={"Household for " + fullName(r)}>
                                <div className="voter-household-heading">
                                  <h3 className="voter-household-title"><TeamOutlined aria-hidden="true" /> Household</h3>
                                  {(household?.can_view_location || canOpenHouseholdManager) && (
                                    <div className="voter-household-actions" role="group" aria-label="Household actions">
                                      {household?.can_view_location && (
                                        <Button className="voter-household-action voter-household-action--primary"
                                          icon={<HomeOutlined aria-hidden="true" />}
                                          aria-haspopup="dialog"
                                          onClick={() => setHouseholdPreview({ id: household.household_id, open: true })}>
                                          Open household
                                        </Button>
                                      )}
                                      {canOpenHouseholdManager && (
                                        <Button
                                          className={`voter-household-action${household?.can_view_location ? "" : " voter-household-action--primary"}`}
                                          icon={household ? <SettingOutlined aria-hidden="true" /> : <UserAddOutlined aria-hidden="true" />}
                                          onClick={() => openHouseholdManager(r)}
                                        >
                                          {household ? "Manage household" : "Create household"}
                                        </Button>
                                      )}
                                    </div>
                                  )}
                                </div>
                                {householdLoading ? (
                                  <LocationLoader inline label="Loading household members" />
                                ) : householdFailed ? (
                                  <Button size="small" onClick={() => loadHousehold(r.recipient_id)}>Retry loading household</Button>
                                ) : household?.members?.length ? (
                                  <div className="voter-household-members">
                                    {household.members.map((member) => (
                                      <div className="voter-household-member" key={member.recipient_id}>
                                        <span>{fullName(member)}</span>
                                        <div className="voter-household-member-meta">
                                          <small>{member.relationship_to_head}</small>
                                          <DeceasedTag isDeceased={member.is_deceased} />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="voter-household-note">No household assigned yet.</span>
                                )}
                              </section>
                              {open && (
                                <MemberAssistanceHistory
                                  masterlist
                                  recipientId={r.recipient_id}
                                  household={household}
                                  canRecord={canEditGeo && !householdLoading && !householdFailed}
                                  onSessionError={unauthorized}
                                />
                              )}
                            </div>
                            <aside className="voter-record-sidecar">
                              <section className="voter-record-house-photo" aria-label={`House photo for ${fullName(r)}`}>
                                <div className="voter-record-sidecar-heading"><HomeOutlined /><span>Registered residence</span></div>
                                {housePhoto ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={housePhoto} alt={`House of ${fullName(r)}`} loading="lazy" decoding="async" />
                                ) : (
                                  <div className="voter-record-house-photo__empty"><HomeOutlined /><span>No house photo recorded</span></div>
                                )}
                              </section>
                              <section className="voter-record-location" aria-label={`Residence location for ${fullName(r)}`}>
                                <div className="voter-record-sidecar-heading"><EnvironmentOutlined /><span>
                                  {household ? "Household residence" : residenceMapUrl ? "Earlier voter location" : "Residence location"}
                                </span></div>
                                {householdLoading || householdFailed ? (
                                  <div className="voter-record-location__empty"><span>{householdFailed ? "Household location unavailable" : "Checking household location…"}</span></div>
                                ) : residenceMapUrl ? (
                                  <>
                                    <dl>
                                      <div><dt>Latitude</dt><dd>{formatCoordinate(residence.latitude)}</dd></div>
                                      <div><dt>Longitude</dt><dd>{formatCoordinate(residence.longitude)}</dd></div>
                                    </dl>
                                    <p>
                                      {residence.location_accuracy_meters != null ? `GPS accuracy ${formatLocationAccuracy(residence.location_accuracy_meters)}` : "Coordinates on record"}
                                      {residence.location_captured_at ? ` · ${fmtDateTime(residence.location_captured_at)}` : ""}
                                    </p>
                                    <Button
                                      block
                                      icon={<EnvironmentOutlined />}
                                      href={residenceMapUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={() => logStaffAction("OPEN_VOTER_MAP", { entityId: r.recipient_id })}
                                    >
                                      View on map
                                    </Button>
                                  </>
                                ) : (
                                  <div className="voter-record-location__empty"><EnvironmentOutlined /><span>
                                    {household?.can_view_location === false ? "Household location is outside your access scope" : "No residence location recorded"}
                                  </span></div>
                                )}
                              </section>
                              <section className="voter-record-qr" aria-label={`Downloadable QR for ${fullName(r)}`}>
                              <div className="voter-record-qr-heading"><QrcodeOutlined /><span>Registry QR</span></div>
                              <div className="voter-record-qr-code">
                                <QRCode id={`voter-qr-${r.recipient_id}`} value={voterQrValue(r, barangayLabel, purokLabel)} size={112} level="M" bgColor="#ffffff" fgColor="#071f3c" />
                              </div>
                              <p>Record #{String(r.recipient_id).padStart(6, "0")} · Precinct {precinct}</p>
                              <Button block icon={<DownloadOutlined />} onClick={() => downloadVoterQr(r)}>Download QR</Button>
                              </section>
                            </aside>
                          </div>
                        </section>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        <div ref={sentinelRef} className="voter-registry-sentinel" />
        {loadingMore ? <LocationLoader progress={loadingProgress} label="Loading more voter records" compact /> : null}
        {loadMoreError ? (
          <div className="dashboard-card dashboard-empty">
            <p role="alert">{loadMoreError}</p>
            <button className="dashboard-retry" type="button" onClick={() => fetchPage(page + 1, true)}>Try loading more</button>
          </div>
        ) : null}
        {!loading && voters.length > 0 && !hasMore ? <p className="voter-registry-end">End of registry results</p> : null}
      </main>

      {confirmContextHolder}

      <Modal
        title={(
          <div className="voter-form-modal-title">
            <span className="voter-form-modal-title__icon"><MessageOutlined /></span>
            <div>
              <strong>Send SMS</strong>
              <span>Send an individual message to this voter</span>
            </div>
          </div>
        )}
        open={smsModalOpen}
        width={560}
        centered
        className="voter-form-modal voter-sms-modal"
        wrapClassName="voter-form-modal-wrap"
        maskClosable={!sendingSms}
        onCancel={closeSmsComposer}
        onOk={() => smsForm.submit()}
        okText="Send SMS"
        okButtonProps={{ disabled: !canEditGeo || !smsVoter?.recipient_id, loading: sendingSms }}
        cancelButtonProps={{ disabled: sendingSms }}
      >
        <div className="voter-sms-recipient">
          <span>Recipient</span>
          <strong>{fullName(smsVoter)}</strong>
          <small>{displayValue(smsVoter?.phone_number)}</small>
        </div>
        <Form form={smsForm} layout="vertical" onFinish={submitSms} className="voter-sms-form">
          <Form.Item
            label="Message"
            name="message"
            rules={[
              { required: true, whitespace: true, message: "Enter the SMS message." },
              { max: 160, message: "The message cannot exceed 160 characters." },
            ]}
          >
            <Input.TextArea
              autoFocus
              rows={6}
              maxLength={160}
              showCount
              placeholder="Type the message to send..."
              disabled={sendingSms}
            />
          </Form.Item>
          <p>Review the recipient and message carefully. Selecting Send SMS immediately submits it to the SMS provider.</p>
        </Form>
      </Modal>

      {editor ? (
        <VoterEditor
          key={editor.record?.recipient_id ?? "create"}
          editing={editor.record}
          open={editor.open}
          canSubmit={editor.record ? canEditGeo : canManageGeo}
          formBarangayOptions={barangayOptions}
          religionOptions={religionOptions}
          tribeOptions={tribeOptions}
          unauthorized={unauthorized}
          onCancel={closeEditor}
          onAfterClose={() => setEditor((current) => current?.open ? current : null)}
          onSaved={async (assignmentChanged, savedVoter) => {
            closeEditor();
            if (assignmentChanged) {
              setExpanded({});
              setLoadedHouseholds({});
            } else if (savedVoter && savedVoter.is_deceased !== editor.record?.is_deceased) {
              const recipientId = Number(savedVoter.recipient_id);
              setHouseholds((current) => Object.fromEntries(Object.entries(current).map(([id, household]) => {
                if (!household?.members?.some((member) => Number(member.recipient_id) === recipientId)) {
                  return [id, household];
                }
                const members = household.members.map((member) => Number(member.recipient_id) === recipientId
                  ? { ...member, is_deceased: savedVoter.is_deceased }
                  : member);
                return [id, { ...household, members }];
              })));
            }
            await fetchPage(1, false);
          }}
        />
      ) : null}

      {householdPreview && (
        <HouseholdDetailsModal
          householdId={householdPreview.id}
          open={householdPreview.open}
          onClose={() => setHouseholdPreview((current) => ({ ...current, open: false }))}
          afterClose={() => setHouseholdPreview((current) => current?.open ? current : null)}
          onSessionError={unauthorized}
          onResidenceSaved={updateHouseholdResidence}
        />
      )}

      <Modal
        title={householdVoter && households[householdVoter.recipient_id]?.household_id ? "Manage household" : "Create household"}
        open={householdModalOpen}
        width={720}
        centered
        className="household-modal"
        okText="Save household"
        confirmLoading={savingHousehold}
        onOk={saveHousehold}
        onCancel={() => {
          if (!savingHousehold && !pendingHouseholdRemoval.current) setHouseholdModalOpen(false);
        }}
      >
        <p className="household-modal-intro">Only voters already in the registry can be added. Each relationship is recorded against the household head.</p>
        {householdMembers.some((member) => member.is_head && member.recipient_id !== householdVoter?.recipient_id) &&
          <p className="household-modal-intro">Review each relationship to the new head before saving.</p>}
        <Select
          showSearch
          filterOption={false}
          value={undefined}
          onSearch={searchHouseholdVoters}
          onSelect={addHouseholdMember}
          placeholder="Search voter name or ID to add a member"
          notFoundContent="Type at least two characters to search voter records"
          options={householdCandidates.map((candidate) => ({
            value: candidate.recipient_id,
            label: fullName(candidate) + " · Record #" + String(candidate.recipient_id).padStart(6, "0"),
          }))}
          className="household-search"
        />
        <div className="household-editor-list">
          {householdMembers.map((member) => {
            const detailsId = "household-relationship-" + member.recipient_id;
            const mustSpecify = member.relationshipChoice === OTHER_RELATIONSHIP;
            const invalid = mustSpecify && validateHouseholdRelationships && !member.relationshipDetail.trim();
            return (
              <div className="household-editor-member" key={member.recipient_id}>
                <div>
                  <strong>{fullName(member)}</strong>
                  <span>Voter record #{String(member.recipient_id).padStart(6, "0")}</span>
                </div>
                {member.is_head ? (
                  <span className="household-head-label">Household head</span>
                ) : (
                  <div className="household-member-actions">
                    <div className="household-relationship">
                      <Select
                        aria-label={"Relationship to household head for " + fullName(member)}
                        value={member.relationshipChoice}
                        options={member.relationshipChoice === UNSPECIFIED_RELATIONSHIP
                          ? [...HOUSEHOLD_RELATIONSHIP_OPTIONS, { value: UNSPECIFIED_RELATIONSHIP, label: "Unspecified", disabled: true }]
                          : HOUSEHOLD_RELATIONSHIP_OPTIONS}
                        disabled={savingHousehold}
                        onChange={(relationshipChoice) => updateHouseholdRelationship(member.recipient_id, { relationshipChoice, relationshipDetail: "" })}
                      />
                      {mustSpecify && (
                        <div className="household-relationship-details">
                          <label htmlFor={detailsId}>Specify relationship</label>
                          <Input
                            id={detailsId}
                            placeholder="Enter relationship"
                            value={member.relationshipDetail}
                            maxLength={RELATIONSHIP_MAX_LENGTH}
                            required
                            disabled={savingHousehold}
                            status={invalid ? "error" : undefined}
                            aria-invalid={invalid || undefined}
                            aria-describedby={invalid ? detailsId + "-error" : undefined}
                            onChange={(event) => updateHouseholdRelationship(member.recipient_id, { relationshipDetail: event.target.value })}
                          />
                          {invalid && <span id={detailsId + "-error"} role="alert">{RELATIONSHIP_REQUIRED_MESSAGE}</span>}
                        </div>
                      )}
                    </div>
                    {households[householdVoter?.recipient_id]?.household_id && (
                      <Button type="link" onClick={() => changeHouseholdHead(member.recipient_id)}>Make head</Button>
                    )}
                    {member.recipient_id !== householdVoter?.recipient_id && (
                      <Button danger type="text" disabled={savingHousehold}
                        aria-label={"Remove " + fullName(member) + " from household"}
                        onClick={() => removeHouseholdMember(member)}>Remove</Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Modal>

    </Layout>
  );
}
