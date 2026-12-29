// import { useState, useEffect } from "react";
// import DataTable from "react-data-table-component";
// import toast from "react-hot-toast";
// import {
//   Loader2,
//   Plus,
//   ArrowLeft,
//   Edit,
//   Trash2,
//   Play,
//   Mail,
//   User,
//   Tv,
//   Search,
//   X,
// } from "lucide-react";
// import API, { API_BASE_URL } from "../../api";
// import { hasFeature } from "../../config/roleConfig";
// import { formatDateTime } from "../../utils/helpers";
// import tableCustomStyles from "../../utils/tableStyles";
// import PageHeader from "../../components/layout/PageHeader";



// const MEDIA_BASE = API_BASE_URL.replace(/\/api\/?$/, "");

// function formatDuration(sec) {
//   if (!sec && sec !== 0) return "—";
//   const m = Math.floor(sec / 60);
//   const s = sec % 60;
//   return `${m}:${String(s).padStart(2, "0")}`;
// }

// const contentTableStyles = {
//   ...tableCustomStyles,
//   rows: {
//     ...tableCustomStyles.rows,
//     style: {
//       ...tableCustomStyles.rows.style,
//       paddingTop: "12px",
//       paddingBottom: "12px",
//       marginTop: "4px",
//       marginBottom: "4px",
//       borderRadius: "8px",
//     },
//     highlightOnHoverStyle: {
//       ...tableCustomStyles.rows.highlightOnHoverStyle,
//       borderRadius: "8px",
//     },
//   },
// };

// export default function ContentManagement({ type = "long" }) {
//   const pageType = type === "short" ? "short" : "long";
//   const isShorts = pageType === "short";

//   const [view, setView] = useState("list"); // list | upload | player | update
//   const [selectedVideo, setSelectedVideo] = useState(null);
//   const [videos, setVideos] = useState([]);
//   const [loading, setLoading] = useState(true);
//   const [error, setError] = useState(null);
//   const [search, setSearch] = useState("");

//   const [formData, setFormData] = useState({
//     title: "",
//     description: "",
//     type: pageType,
//     duration: "",
//   });
//   const [videoFile, setVideoFile] = useState(null);
//   const [submitting, setSubmitting] = useState(false);

//   useEffect(() => {
//     fetchVideos();
//   }, [pageType, isShorts]);

//   const fetchVideos = async () => {
//     try {
//       setLoading(true);
//       setError(null);
//       const res = await API.get(
//         `/adminvideo?videoType=${pageType}`,
//       );
//       setVideos(res.data?.videos || []);
//     } catch (err) {
//       console.error("Failed to fetch videos:", err);
//       setError("Failed to load videos. Please try again.");
//       toast.error("Failed to load videos");
//     } finally {
//       setLoading(false);
//     }
//   };

//   const handleSubmit = async (e) => {
//     e.preventDefault();

//     if (view === "upload" && !videoFile) {
//       toast.error("Please select a video file");
//       return;
//     }

//     if (!formData.title.trim()) {
//       toast.error("Title is required");
//       return;
//     }

//     const data = new FormData();
//     data.append("title", formData.title.trim());
//     if (formData.description)
//       data.append("description", formData.description.trim());
//     data.append("type", pageType);
//     if (formData.duration) data.append("duration", formData.duration);
//     if (videoFile) data.append("video", videoFile);

//     try {
//       setSubmitting(true);

//       if (view === "upload") {
//         await API.post(`/adminvideo/upload`, data);
//         toast.success(
//           isShorts
//             ? "Short uploaded successfully!"
//             : "Video uploaded successfully!",
//         );
//       } else if (view === "update" && selectedVideo) {
//         await API.put(
//           `/adminvideo/update/${selectedVideo._id}`,
//           data,
//         );
//         toast.success("Video updated successfully!");
//       }

//       await fetchVideos();
//       resetForm();
//       setView("list");
//     } catch (err) {
//       console.error(err);
//       toast.error(
//         err.response?.data?.message || "Operation failed. Please try again.",
//       );
//     } finally {
//       setSubmitting(false);
//     }
//   };

//   const resetForm = () => {
//     setFormData({ title: "", description: "", type: pageType, duration: "" });
//     setVideoFile(null);
//     setSelectedVideo(null);
//   };

//   const handleDelete = async (id) => {
//     if (!window.confirm("Are you sure you want to delete this video?")) return;

//     try {
//       await API.delete(`/adminvideo/${id}`);
//       toast.success("Video deleted successfully");
//       fetchVideos();
//       if (view === "player") setView("list");
//     } catch {
//       toast.error("Failed to delete video");
//     }
//   };

//   // ================= FILTERED DATA =================
//   const filteredVideos = videos.filter((v) => {
//     const q = search.toLowerCase();
//     return (
//       v.title?.toLowerCase().includes(q) ||
//       v.uploadedBy?.name?.toLowerCase().includes(q) ||
//       v.uploadedBy?.email?.toLowerCase().includes(q) ||
//       v.channel?.name?.toLowerCase().includes(q) ||
//       v.type?.toLowerCase().includes(q)
//     );
//   });

//   // ================= TABLE COLUMNS =================
//   const columns = [
//     {
//       name: "Thumbnail",
//       width: "140px",
//       cell: (row) => {
//         const thumbSrc = row.thumbnail
//           ? row.thumbnail.startsWith("http")
//             ? row.thumbnail
//             : `${MEDIA_BASE}/${row.thumbnail}`
//           : null;

//         const videoSrc = row.videoUrl?.startsWith("http")
//           ? row.videoUrl
//           : `${MEDIA_BASE}/${row.videoUrl}`;

//         return (
//           <div
//             className="relative w-28 h-16 rounded-lg overflow-hidden cursor-pointer group bg-bp-elevated"
//             onClick={(e) => {
//               e.stopPropagation();
//               setSelectedVideo(row);
//               setView("player");
//             }}
//           >
//             {thumbSrc ? (
//               <img
//                 src={thumbSrc}
//                 alt={row.title}
//                 className="w-full h-full object-cover"
//               />
//             ) : (
//               <video
//                 src={videoSrc}
//                 muted
//                 className="w-full h-full object-cover"
//               />
//             )}
//             <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
//               <Play size={22} style={{ color: "#fff" }} />
//             </div>
//           </div>
//         );
//       },
//     },
//     {
//       name: "Title",
//       selector: (row) => row.title,
//       sortable: true,
//       grow: 2,
//       cell: (row) => (
//         <div className="py-2">
//           <p className="font-medium text-white line-clamp-1">{row.title}</p>
//           <p className="text-xs text-bp-text-muted mt-0.5">
//             {row.category?.name || "—"} • {formatDuration(row.duration)} • {isShorts ? "Short" : "Long"}
//           </p>
//         </div>
//       ),
//     },
//     {
//       name: "Uploaded By",
//       grow: 1.5,
//       cell: (row) => {
//         const uploader = row.uploadedBy;
//         return (
//           <div className="flex items-center gap-2 py-1">
//             <div className="w-8 h-8 rounded-full bg-bp-blue/20 text-bp-blue flex items-center justify-center text-xs font-bold flex-shrink-0">
//               {uploader?.name?.charAt(0)?.toUpperCase() || "U"}
//             </div>
//             <div className="min-w-0">
//               <p className="text-sm font-medium text-white truncate">
//                 {uploader?.name || "Unknown"}
//               </p>
//               <p className="text-xs text-bp-text-muted truncate flex items-center gap-1">
//                 <Mail size={11} />
//                 {uploader?.email || "—"}
//               </p>
//             </div>
//           </div>
//         );
//       },
//     },
//     {
//       name: "Channel",
//       cell: (row) =>
//         row.channel ? (
//           <span className="inline-flex items-center gap-1 text-sm text-bp-yellow bg-bp-yellow/10 border border-bp-yellow/20 px-2.5 py-1 rounded-full">
//             <Tv size={13} />
//             {row.channel.name || row.channel.handle}
//           </span>
//         ) : (
//           <span className="text-bp-text-muted text-sm">—</span>
//         ),
//     },
//     {
//       name: "Views",
//       selector: (row) => row.views || 0,
//       sortable: true,
//       width: "90px",
//       cell: (row) => (
//         <span className="font-medium text-white">{row.views || 0}</span>
//       ),
//     },
//     {
//       name: "Date",
//       selector: (row) => row.createdAt,
//       sortable: true,
//       width: "160px",
//       cell: (row) => (
//         <span className="text-sm text-bp-text-muted">
//           {formatDateTime(row.createdAt)}
//         </span>
//       ),
//     },
//     {
//       name: "Actions",
//       width: "130px",
//       cell: (row) => (
//         <div className="flex items-center gap-2">
//           <button
//             onClick={(e) => {
//               e.stopPropagation();
//               setSelectedVideo(row);
//               setView("player");
//             }}
//             className="p-1.5 rounded-lg bg-bp-blue/10 text-bp-blue hover:bg-bp-blue/20 border border-bp-blue/20 transition"
//             title="Play"
//           >
//             <Play size={16} />
//           </button>
//           {hasFeature("canUploadVideo") && (
//             <button
//               onClick={(e) => {
//                 e.stopPropagation();
//                 setSelectedVideo(row);
//                 setFormData({
//                   title: row.title,
//                   description: row.description || "",
//                   type: pageType,
//                   duration: row.duration || "",
//                 });
//                 setView("update");
//               }}
//               className="p-1.5 rounded-lg bg-bp-cyan/10 text-bp-cyan hover:bg-bp-cyan/20 border border-bp-cyan/20 transition"
//               title="Edit"
//             >
//               <Edit size={16} />
//             </button>
//           )}
//           {hasFeature("canModerateContent") && (
//             <button
//               onClick={(e) => {
//                 e.stopPropagation();
//                 handleDelete(row._id);
//               }}
//               className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20 transition"
//               title="Delete"
//             >
//               <Trash2 size={16} />
//             </button>
//           )}
//         </div>
//       ),
//     },
//   ];

//   // ================= VIDEO PLAYER VIEW =================
//   if (view === "player" && selectedVideo) {
//     const videoSrc = selectedVideo.videoUrl?.startsWith("http")
//       ? selectedVideo.videoUrl
//       : `${MEDIA_BASE}/${selectedVideo.videoUrl}`;

//     const uploader = selectedVideo.uploadedBy;
//     const channel = selectedVideo.channel;

//     return (
//       <div className="text-white">
//         <button
//           onClick={() => setView("list")}
//           className="mb-6 flex items-center gap-2 text-bp-text-secondary hover:text-bp-text transition"
//         >
//           <ArrowLeft size={20} />
//           Back to list
//         </button>

//         <div className="max-w-6xl mx-auto">
//           <div className="bg-bp-card rounded-xl overflow-hidden shadow-2xl">
//             <video
//               src={videoSrc}
//               controls
//               autoPlay
//               playsInline
//               className="w-full aspect-video"
//               onError={() =>
//                 toast.error("Cannot load video – check file or server")
//               }
//             />
//           </div>

//           <div className="mt-6">
//             <h2 className="text-2xl md:text-3xl font-bold text-white">
//               {selectedVideo.title}
//             </h2>
//             <p className="text-bp-text-secondary mt-2">
//               {selectedVideo.description || "No description provided"}
//             </p>

//             {/* Uploader + Channel */}
//             <div className="mt-6 p-5 bg-bp-card rounded-xl">
//               <h3 className="text-sm font-semibold text-bp-text-secondary uppercase tracking-wider mb-4">
//                 Uploaded By
//               </h3>
//               <div className="flex flex-col sm:flex-row sm:items-center gap-4">
//                 <div className="flex items-center gap-3">
//                   <div className="w-12 h-12 rounded-full bg-bp-blue text-white flex items-center justify-center text-lg font-bold">
//                     {uploader?.name?.charAt(0)?.toUpperCase() || "U"}
//                   </div>
//                   <div>
//                     <p className="font-semibold text-white flex items-center gap-2">
//                       <User size={16} className="text-bp-blue" />
//                       {uploader?.name || "Unknown User"}
//                     </p>
//                     <p className="text-sm text-bp-text-secondary flex items-center gap-2 mt-0.5">
//                       <Mail size={14} />
//                       {uploader?.email || "No email"}
//                     </p>
//                   </div>
//                 </div>

//                 {channel && (
//                   <div className="sm:ml-auto flex items-center gap-2 px-4 py-2 bg-bp-elevated rounded-lg">
//                     <Tv size={16} className="text-bp-yellow" />
//                     <div>
//                       <p className="text-xs text-bp-text-secondary">Channel</p>
//                       <p className="font-medium text-white">
//                         {channel.name || channel.handle || "—"}
//                       </p>
//                     </div>
//                   </div>
//                 )}
//               </div>
//             </div>

//             <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6 text-sm">
//               <div>
//                 <div className="text-bp-text-muted">Category</div>
//                 <div className="font-medium text-white">
//                   {selectedVideo.category?.name || "—"}
//                 </div>
//               </div>
//               <div>
//                 <div className="text-bp-text-muted">Type</div>
//                 <div className="font-medium text-white">
//                   {isShorts ? "Short" : "Long"}
//                 </div>
//               </div>
//               <div>
//                 <div className="text-bp-text-muted">Duration</div>
//                 <div className="font-medium text-white">
//                   {selectedVideo.duration
//                     ? `${selectedVideo.duration} sec`
//                     : "—"}
//                 </div>
//               </div>
//               <div>
//                 <div className="text-bp-text-muted">Views</div>
//                 <div className="font-medium text-white">
//                   {selectedVideo.views || 0}
//                 </div>
//               </div>
//               <div>
//                 <div className="text-bp-text-muted">Uploaded</div>
//                 <div className="font-medium text-white">
//                   {formatDateTime(selectedVideo.createdAt)}
//                 </div>
//               </div>
//             </div>

//             <div className="mt-8 flex flex-wrap gap-4">
//               {hasFeature("canUploadVideo") && (
//                 <button
//                   onClick={() => {
//                     setFormData({
//                       title: selectedVideo.title,
//                       description: selectedVideo.description || "",
//                       type: pageType,
//                       duration: selectedVideo.duration || "",
//                     });
//                     setView("update");
//                   }}
//                   className="flex items-center gap-2 bg-bp-elevated border border-bp-border text-bp-text-secondary hover:text-bp-text hover:bg-bp-hover px-6 py-3 rounded-lg text-sm font-semibold transition-all duration-200"
//                 >
//                   <Edit size={18} />
//                   Edit Video
//                 </button>
//               )}
//               {hasFeature("canModerateContent") && (
//                 <button
//                   onClick={() => handleDelete(selectedVideo._id)}
//                   className="flex items-center gap-2 text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 px-6 py-3 rounded-lg text-sm font-semibold transition-all duration-200"
//                 >
//                   <Trash2 size={18} />
//                   Delete Video
//                 </button>
//               )}
//             </div>
//           </div>
//         </div>
//       </div>
//     );
//   }

//   // ================= FORM (UPLOAD / UPDATE) =================
//   if (view === "upload" || view === "update") {
//     const isUpdate = view === "update";

//     return (
//       <div className="flex items-start justify-center py-10 px-4">
//         <div className="bg-bp-card p-8 rounded-2xl shadow-xl w-full max-w-xl">
//           <h2 className="text-2xl font-bold text-white mb-6 text-center">
//             {isUpdate
//               ? isShorts
//                 ? "Update Short"
//                 : "Update Video"
//               : isShorts
//                 ? "Upload New Short"
//                 : "Upload New Video"}
//           </h2>

//           <form onSubmit={handleSubmit} className="space-y-5">
//             <div>
//               <label className="block text-sm font-medium text-white mb-1.5">
//                 Title *
//               </label>
//               <input
//                 required
//                 placeholder="Enter video title"
//                 className="w-full px-4 py-3 bg-bp-elevated border border-bp-border rounded-lg 
//                            text-white placeholder:text-bp-text-muted focus:outline-none focus:ring-2 focus:ring-bp-blue focus:border-bp-blue"
//                 value={formData.title}
//                 onChange={(e) =>
//                   setFormData({ ...formData, title: e.target.value })
//                 }
//               />
//             </div>

//             <div>
//               <label className="block text-sm font-medium text-white mb-1.5">
//                 Description
//               </label>
//               <textarea
//                 rows={3}
//                 placeholder="Enter description (optional)"
//                 className="w-full px-4 py-3 bg-bp-elevated border border-bp-border rounded-lg 
//                            text-white placeholder:text-bp-text-muted focus:outline-none focus:ring-2 focus:ring-bp-blue focus:border-bp-blue"
//                 value={formData.description}
//                 onChange={(e) =>
//                   setFormData({ ...formData, description: e.target.value })
//                 }
//               />
//             </div>

//             <div>
//               <label className="block text-sm font-medium text-white mb-1.5">
//                 Type *
//               </label>
//               <select
//                 disabled
//                 className="w-full px-4 py-3 bg-bp-elevated border border-bp-border rounded-lg 
//                            text-white focus:outline-none focus:ring-2 focus:ring-bp-blue focus:border-bp-blue"
//                 value={formData.type}
//                 onChange={(e) =>
//                   setFormData({ ...formData, type: e.target.value })
//                 }
//               >
//                 <option value="short">Short</option>
//                 <option value="long">Long</option>
//               </select>
//             </div>

//             <div>
//               <label className="block text-sm font-medium text-white mb-1.5">
//                 Duration (seconds)
//               </label>
//               <input
//                 type="number"
//                 placeholder="e.g. 120"
//                 className="w-full px-4 py-3 bg-bp-elevated border border-bp-border rounded-lg 
//                            text-white placeholder:text-bp-text-muted focus:outline-none focus:ring-2 focus:ring-bp-blue focus:border-bp-blue"
//                 value={formData.duration}
//                 onChange={(e) =>
//                   setFormData({ ...formData, duration: e.target.value })
//                 }
//               />
//             </div>

//             <div>
//               <label className="block text-sm font-medium text-white mb-1.5">
//                 {isUpdate ? "Replace Video (optional)" : "Video File *"}
//               </label>
//               <input
//                 type="file"
//                 accept="video/*"
//                 onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
//                 className="w-full px-3 py-2 bg-bp-elevated border border-bp-border rounded-lg text-white
//                            file:mr-4 file:py-2 file:px-5 file:rounded file:border-0 file:text-sm 
//                            file:bg-bp-blue/20 file:text-bp-blue hover:file:bg-bp-blue/30"
//               />
//             </div>

//             <div className="flex gap-4 pt-4">
//               {hasFeature("canUploadVideo") && (
//                 <button
//                   type="submit"
//                   disabled={submitting}
//                   className={`flex-1 py-3 rounded-lg font-semibold transition flex items-center justify-center gap-2 ${
//                     submitting
//                       ? "bg-bp-border cursor-not-allowed text-bp-text-secondary"
//                       : "bg-bp-blue hover:bg-bp-blue text-white"
//                   }`}
//                 >
//                   {submitting && <Loader2 size={18} className="animate-spin" />}
//                   {submitting
//                     ? isUpdate
//                       ? "Updating..."
//                       : "Uploading..."
//                     : isUpdate
//                       ? "Update Video"
//                       : isShorts
//                         ? "Upload Short"
//                         : "Upload Video"}
//                 </button>
//               )}

//               <button
//                 type="button"
//                 onClick={() => {
//                   resetForm();
//                   setView("list");
//                 }}
//                 className="flex-1 py-3 bg-bp-elevated hover:bg-bp-border text-white rounded-lg font-medium transition border border-bp-border"
//               >
//                 Cancel
//               </button>
//             </div>
//           </form>
//         </div>
//       </div>
//     );
//   }

//   // ================= LIST VIEW (DATA TABLE) =================
//   return (
//     <div>

//       <div className="max-w-7xl mx-auto">
//         {/* Header with Title and Search */}
//         <PageHeader
//           title={isShorts ? "Shorts Management" : "Video Management"}
//           subtitle={`${videos.length} ${isShorts ? "shorts" : "videos"} total`}
//           className="mb-8"
//         >
//           <div className="relative w-full md:w-80">
//             <Search
//               size={16}
//               className="absolute left-3 top-1/2 -translate-y-1/2 text-bp-text-muted pointer-events-none"
//             />
//             <input
//               type="text"
//               placeholder="Search by title, user, email, channel..."
//               value={search}
//               onChange={(e) => setSearch(e.target.value)}
//               className="w-full pl-9 pr-9 py-2.5 bg-bp-surface/60 border border-bp-border/50 rounded-xl
//                          text-bp-text text-sm placeholder:text-bp-text-muted focus:outline-none focus:ring-2 focus:ring-bp-blue/30 focus:border-bp-blue/40 hover:border-bp-border transition-colors duration-200"
//             />
//             {search && (
//               <button
//                 type="button"
//                 onClick={() => setSearch("")}
//                 className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-bp-text-muted hover:text-bp-text hover:bg-bp-elevated transition-colors duration-150"
//               >
//                 <X size={14} />
//               </button>
//             )}
//           </div>
//           {hasFeature("canUploadVideo") && (
//             <button
//               onClick={() => setView("upload")}
//               className="flex items-center justify-center gap-2 bg-bp-elevated border border-bp-border text-bp-text-secondary hover:text-bp-text hover:bg-bp-hover px-6 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 whitespace-nowrap"
//             >
//               <Plus size={18} />
//               {isShorts ? "Upload Short" : "Upload Video"}
//             </button>
//           )}
//         </PageHeader>

//         {error && (
//           <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-4 rounded-xl mb-6">
//             {error}
//           </div>
//         )}

//         {/* Data Table */}
//         <div className="bg-bp-card rounded-2xl overflow-hidden">
//           <DataTable
//             columns={columns}
//             data={filteredVideos}
//             progressPending={loading}
//             progressComponent={
//               <div className="py-12 text-center text-bp-text-muted">
//                 Loading videos...
//               </div>
//             }
//             pagination
//             paginationPerPage={10}
//             paginationRowsPerPageOptions={[5, 10, 15, 25, 50]}
//             customStyles={contentTableStyles}
//             highlightOnHover
//             pointerOnHover={false}
//             noDataComponent={
//               <div className="py-12 text-center text-bp-text-muted">
//                 <p className="text-sm">No videos found</p>
//                 <p className="mt-2 text-sm">
//                   {search
//                     ? "Try a different search term"
//                     : "Start by uploading a new video"}
//                 </p>
//               </div>
//             }
//             onRowClicked={(row) => {
//               setSelectedVideo(row);
//               setView("player");
//             }}
//           />
//         </div>
//       </div>
//     </div>
//   );
// }


import { useState, useEffect, useCallback } from "react";
import DataTable from "react-data-table-component";
import toast from "react-hot-toast";
import {
  Loader2,
  ArrowLeft,
  Edit,
  Trash2,
  Play,
  Mail,
  User,
  Tv,
  Search,
  X,
  Eye,
  Clock,
  Heart,
  MessageCircle,
} from "lucide-react";
import API, { API_BASE_URL } from "../../api";
import { hasFeature } from "../../config/roleConfig";
import { formatDateTime } from "../../utils/helpers";
import tableCustomStyles from "../../utils/tableStyles";
import {
  PAGINATION_PER_PAGE,
  PAGINATION_OPTIONS,
} from "../../utils/paginationConfig";
import PageHeader from "../../components/layout/PageHeader";

const MEDIA_BASE = API_BASE_URL.replace(/\/api\/?$/, "");

function formatDuration(sec) {
  if (sec === null || sec === undefined || sec === "") return "—";
  const n = Number(sec);
  if (!Number.isFinite(n) || n < 0) return "—";
  // stored duration can be fractional seconds (e.g. 8.613991) — round to whole seconds
  const total = Math.round(n);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const contentTableStyles = {
  ...tableCustomStyles,
  rows: {
    ...tableCustomStyles.rows,
    style: {
      ...tableCustomStyles.rows?.style,
      paddingTop: "12px",
      paddingBottom: "12px",
    },
  },
};

export default function ContentManagement({ type = "long" }) {
  const pageType = type === "short" ? "short" : "long";
  const isShorts = pageType === "short";

  const [view, setView] = useState("list");
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("all");

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    type: pageType,
    duration: "",
  });
  const [videoFile, setVideoFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchVideos = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await API.get(`/adminvideo?videoType=${pageType}`);
      setVideos(res.data?.videos || []);
    } catch (err) {
      console.error("Failed to fetch videos:", err);
      setError("Failed to load videos. Please try again.");
      toast.error("Failed to load videos");
    } finally {
      setLoading(false);
    }
  }, [pageType]);

  useEffect(() => {
    fetchVideos();
  }, [fetchVideos]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (view === "upload" && !videoFile) {
      toast.error("Please select a video file");
      return;
    }
    if (!formData.title.trim()) {
      toast.error("Title is required");
      return;
    }

    const data = new FormData();
    data.append("title", formData.title.trim());
    if (formData.description) data.append("description", formData.description.trim());
    data.append("type", pageType);
    if (formData.duration) data.append("duration", formData.duration);
    if (videoFile) data.append("video", videoFile);

    try {
      setSubmitting(true);
      if (view === "upload") {
        await API.post(`/adminvideo/upload`, data);
        toast.success(isShorts ? "Short uploaded successfully!" : "Video uploaded successfully!");
      } else if (view === "update" && selectedVideo) {
        await API.put(`/adminvideo/update/${selectedVideo._id}`, data);
        toast.success("Video updated successfully!");
      }
      await fetchVideos();
      resetForm();
      setView("list");
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || "Operation failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setFormData({ title: "", description: "", type: pageType, duration: "" });
    setVideoFile(null);
    setSelectedVideo(null);
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this video?")) return;
    try {
      await API.delete(`/adminvideo/${id}`);
      toast.success("Video deleted successfully");
      fetchVideos();
      if (view === "player") setView("list");
    } catch {
      toast.error("Failed to delete video");
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (!selectedVideo?._id || !commentId) return;
    if (!window.confirm("Are you sure you want to delete this comment?")) return;

    try {
      await API.delete(
        `/adminvideo/${selectedVideo._id}/comment/${commentId}`,
      );
      setSelectedVideo((current) => ({
        ...current,
        comments: (current.comments || []).filter(
          (comment) => comment._id !== commentId,
        ),
      }));
      setVideos((current) =>
        current.map((video) =>
          video._id === selectedVideo._id
            ? {
                ...video,
                comments: (video.comments || []).filter(
                  (comment) => comment._id !== commentId,
                ),
              }
            : video,
        ),
      );
      toast.success("Comment deleted successfully");
    } catch (err) {
      console.error("Failed to delete comment:", err);
      toast.error(
        err.response?.data?.message ||
          "Failed to delete comment. Please try again.",
      );
    }
  };

  const filteredVideos = videos
    .filter((v) => {
      const q = search.toLowerCase();
      const matchesSearch =
        v.title?.toLowerCase().includes(q) ||
        v.uploadedBy?.name?.toLowerCase().includes(q) ||
        v.uploadedBy?.email?.toLowerCase().includes(q) ||
        v.channel?.name?.toLowerCase().includes(q) ||
        v.type?.toLowerCase().includes(q);

      if (!matchesSearch || dateFilter === "all") return matchesSearch;

      const uploadedAt = new Date(v.createdAt).getTime();
      if (!Number.isFinite(uploadedAt)) return false;

      const now = Date.now();
      if (dateFilter === "today") {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        return uploadedAt >= startOfToday.getTime();
      }

      const days = dateFilter === "week" ? 7 : 30;
      return uploadedAt >= now - days * 24 * 60 * 60 * 1000;
    })
    .sort(
      (a, b) =>
        (new Date(b.createdAt).getTime() || 0) -
        (new Date(a.createdAt).getTime() || 0),
    );

  const summaryStats = [
    {
      label: isShorts ? "Total shorts" : "Total videos",
      value: videos.length,
      icon: Play,
      color: "text-blue-600 bg-blue-50",
    },
    {
      label: "Views",
      value: videos.reduce(
        (total, video) => total + (Number(video.views) || 0),
        0,
      ),
      icon: Eye,
      color: "text-indigo-600 bg-indigo-50",
    },
    {
      label: "Likes",
      value: videos.reduce(
        (total, video) => total + (Number(video.likesCount) || 0),
        0,
      ),
      icon: Heart,
      color: "text-rose-600 bg-rose-50",
    },
    {
      label: "Comments",
      value: videos.reduce(
        (total, video) => total + (video.comments?.length || 0),
        0,
      ),
      icon: MessageCircle,
      color: "text-emerald-600 bg-emerald-50",
    },
  ];

  const columns = [
    {
      name: "Thumbnail",
      width: "140px",
      cell: (row) => {
        const thumbSrc = row.thumbnail
          ? row.thumbnail.startsWith("http")
            ? row.thumbnail
            : `${MEDIA_BASE}/${row.thumbnail}`
          : null;
        const videoSrc = row.videoUrl?.startsWith("http")
          ? row.videoUrl
          : `${MEDIA_BASE}/${row.videoUrl}`;

        return (
          <div
            className="relative w-28 h-16 rounded-xl overflow-hidden cursor-pointer group bg-slate-100 shadow-sm"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedVideo(row);
              setView("player");
            }}
          >
            {thumbSrc ? (
              <img src={thumbSrc} alt={row.title} className="w-full h-full object-cover" />
            ) : (
              <video src={videoSrc} muted className="w-full h-full object-cover" />
            )}
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <div className="w-9 h-9 rounded-full bg-white/90 flex items-center justify-center">
                <Play size={16} className="text-slate-800 ml-0.5" />
              </div>
            </div>
          </div>
        );
      },
    },
    {
      name: "Title",
      selector: (row) => row.title,
      sortable: true,
      grow: 2,
      cell: (row) => (
        <div className="py-1">
          <p className="font-medium text-[13.5px] text-slate-800 line-clamp-1">{row.title}</p>
          <p className="text-[12px] text-slate-400 mt-0.5 flex items-center gap-1.5">
            <span>{row.category?.name || "—"}</span>
            <span>·</span>
            <Clock size={11} />
            <span>{formatDuration(row.duration)}</span>
            <span>·</span>
            <span>{isShorts ? "Short" : "Long"}</span>
          </p>
        </div>
      ),
    },
    {
      name: "Uploaded By",
      grow: 1.5,
      cell: (row) => {
        const uploader = row.uploadedBy;
        return (
          <div className="flex items-center gap-2.5 py-1">
            <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-bold flex-shrink-0">
              {uploader?.name?.charAt(0)?.toUpperCase() || "U"}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-slate-800 truncate">
                {uploader?.name || "Unknown"}
              </p>
              <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                <Mail size={11} />
                {uploader?.email || "—"}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      name: "Channel",
      cell: (row) =>
        row.channel ? (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-amber-600 bg-amber-50 px-2.5 py-1 rounded-full">
            <Tv size={12} />
            {row.channel.name || row.channel.handle}
          </span>
        ) : (
          <span className="text-slate-400 text-sm">—</span>
        ),
    },
    {
      name: "Views",
      selector: (row) => row.views || 0,
      sortable: true,
      width: "90px",
      cell: (row) => (
        <div className="flex items-center gap-1.5">
          <Eye size={13} className="text-slate-400" />
          <span className="font-medium text-[13px] text-slate-700">{row.views || 0}</span>
        </div>
      ),
    },
    {
      name: "Likes",
      selector: (row) => row.likesCount || 0,
      sortable: true,
      width: "90px",
      cell: (row) => (
        <div className="flex items-center gap-1.5">
          <Heart size={13} className="text-rose-400" />
          <span className="font-medium text-[13px] text-slate-700">
            {row.likesCount || 0}
          </span>
        </div>
      ),
    },
    {
      name: "Comments",
      selector: (row) => row.comments?.length || 0,
      sortable: true,
      width: "110px",
      cell: (row) => (
        <div className="flex items-center gap-1.5">
          <MessageCircle size={13} className="text-emerald-500" />
          <span className="font-medium text-[13px] text-slate-700">
            {row.comments?.length || 0}
          </span>
        </div>
      ),
    },
    {
      name: "Date",
      selector: (row) => row.createdAt,
      sortable: true,
      width: "150px",
      cell: (row) => (
        <span className="text-[13px] text-slate-500">{formatDateTime(row.createdAt)}</span>
      ),
    },
    {
      name: "Actions",
      width: "180px",
      cell: (row) => (
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setSelectedVideo(row);
              setView("player");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-blue-600 bg-blue-50 hover:bg-blue-100 transition text-xs font-semibold"
            title="View video details"
          >
            <Eye size={15} />
            View
          </button>
          {hasFeature("canUploadVideo") && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setSelectedVideo(row);
                setFormData({
                  title: row.title,
                  description: row.description || "",
                  type: pageType,
                  duration: row.duration || "",
                });
                setView("update");
              }}
              className="p-2 rounded-lg text-cyan-600 bg-cyan-50 hover:bg-cyan-100 transition"
              title="Edit"
            >
              <Edit size={15} />
            </button>
          )}
          {hasFeature("canModerateContent") && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleDelete(row._id);
              }}
              className="p-2 rounded-lg text-red-500 bg-red-50 hover:bg-red-100 transition"
              title="Delete"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      ),
    },
  ];

  // ================= VIDEO PLAYER VIEW =================
  if (view === "player" && selectedVideo) {
    const videoSrc = selectedVideo.videoUrl?.startsWith("http")
      ? selectedVideo.videoUrl
      : `${MEDIA_BASE}/${selectedVideo.videoUrl}`;
    const uploader = selectedVideo.uploadedBy;
    const channel = selectedVideo.channel;
    const comments = Array.isArray(selectedVideo.comments)
      ? selectedVideo.comments
      : [];
    const likedBy = Array.isArray(selectedVideo.likedBy)
      ? selectedVideo.likedBy
      : [];

    return (
      <div className="space-y-5 animate-in fade-in duration-300">
        <button
          onClick={() => setView("list")}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-slate-500 hover:text-slate-800 bg-white border border-slate-200 rounded-xl transition shadow-sm"
        >
          <ArrowLeft size={16} />
          Back to list
        </button>

        <div className="max-w-5xl mx-auto space-y-5">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <video
              src={videoSrc}
              controls
              autoPlay
              playsInline
              className="w-full aspect-video bg-slate-900"
              onError={() => toast.error("Cannot load video – check file or server")}
            />
          </div>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6">
            <h2 className="text-xl md:text-2xl font-bold text-slate-800">{selectedVideo.title}</h2>
            <p className="text-slate-500 mt-2 text-[14px]">
              {selectedVideo.description || "No description provided"}
            </p>

            <div className="mt-5 p-4 bg-slate-50 border border-slate-100 rounded-xl">
              <h3 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Uploaded By
              </h3>
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-base font-bold">
                    {uploader?.name?.charAt(0)?.toUpperCase() || "U"}
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800 flex items-center gap-1.5 text-[14px]">
                      <User size={14} className="text-blue-500" />
                      {uploader?.name || "Unknown User"}
                    </p>
                    <p className="text-[12px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                      <Mail size={12} />
                      {uploader?.email || "No email"}
                    </p>
                  </div>
                </div>
                {channel && (
                  <div className="sm:ml-auto flex items-center gap-2 px-3.5 py-2 bg-amber-50 border border-amber-100 rounded-xl">
                    <Tv size={15} className="text-amber-500" />
                    <div>
                      <p className="text-[10px] text-amber-600/70 font-medium">
                        Channel
                      </p>
                      <p className="font-medium text-amber-700 text-[13px]">
                        {channel.name || channel.handle || "—"}
                      </p>
                      {channel.handle && (
                        <p className="text-[11px] text-amber-600/70">
                          @{channel.handle}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                {
                  label: "Views",
                  value: selectedVideo.views || 0,
                  icon: <Eye size={18} />,
                  color: "text-blue-600 bg-blue-50",
                },
                {
                  label: "Likes",
                  value: selectedVideo.likesCount || 0,
                  icon: <Heart size={18} />,
                  color: "text-rose-600 bg-rose-50",
                },
                {
                  label: "Comments",
                  value: comments.length,
                  icon: <MessageCircle size={18} />,
                  color: "text-emerald-600 bg-emerald-50",
                },
              ].map(({ label, value, icon, color }) => (
                <div
                  key={label}
                  className="flex items-center gap-3 p-4 border border-slate-100 rounded-xl"
                >
                  <div className={`p-2.5 rounded-xl ${color}`}>
                    {icon}
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">{label}</p>
                    <p className="font-bold text-slate-800 text-lg">{value}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 text-sm">
              {[
                { label: "Category", value: selectedVideo.category?.name || "—" },
                { label: "Type", value: isShorts ? "Short" : "Long" },
                {
                  label: "Duration",
                  value: selectedVideo.duration ? formatDuration(selectedVideo.duration) : "—",
                },
                { label: "Uploaded", value: formatDateTime(selectedVideo.createdAt) },
                { label: "Status", value: selectedVideo.status || "active" },
                {
                  label: "Processing",
                  value: selectedVideo.processingStatus || "ready",
                },
                {
                  label: "Monetized",
                  value: selectedVideo.isMonetized === false ? "No" : "Yes",
                },
                {
                  label: "Video ID",
                  value: selectedVideo._id || "—",
                },
                {
                  label: "Uploader ID",
                  value: uploader?._id || "—",
                },
                {
                  label: "Channel ID",
                  value: channel?._id || "—",
                },
              ].map((item) => (
                <div key={item.label}>
                  <div className="text-[11px] text-slate-400 font-medium mb-0.5">{item.label}</div>
                  <div className="font-medium text-slate-800 text-[13px]">{item.value}</div>
                </div>
              ))}
            </div>

            {selectedVideo.hashtags?.length > 0 && (
              <div className="mt-5">
                <p className="text-[11px] text-slate-400 font-medium mb-2">
                  Hashtags
                </p>
                <div className="flex flex-wrap gap-2">
                  {selectedVideo.hashtags.map((hashtag) => (
                    <span
                      key={hashtag}
                      className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-600 text-xs"
                    >
                      #{hashtag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="font-semibold text-slate-800">
                Liked By ({selectedVideo.likesCount || likedBy.length})
              </h3>
              {likedBy.length === 0 ? (
                <p className="mt-3 text-sm text-slate-400">
                  No liked-user details available.
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {likedBy.map((user) => (
                    <div
                      key={user._id}
                      className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-100 rounded-xl"
                    >
                      <div className="w-9 h-9 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center text-sm font-bold">
                        {user.name?.charAt(0)?.toUpperCase() || "U"}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-slate-700 text-[13px] truncate">
                          {user.name || "Unknown User"}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {user.email || "No email"}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="font-semibold text-slate-800">
                Comments ({comments.length})
              </h3>
              {comments.length === 0 ? (
                <p className="mt-3 text-sm text-slate-400">
                  No comments on this video.
                </p>
              ) : (
                <div className="mt-3 space-y-3 max-h-72 overflow-y-auto pr-1">
                  {comments.map((comment, index) => (
                    <div
                      key={`${comment.createdAt || "comment"}-${index}`}
                      className="p-3 bg-slate-50 border border-slate-100 rounded-xl"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium text-slate-700 text-[13px]">
                          {comment.commentedBy?.name ||
                            comment.userName ||
                            "Anonymous"}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatDateTime(comment.createdAt)}
                        </p>
                      </div>
                      {(comment.commentedBy?.email || comment.user) && (
                        <p className="mt-1 text-[11px] text-slate-400">
                          {comment.commentedBy?.email ||
                            `User ID: ${comment.user}`}
                        </p>
                      )}
                      <p className="mt-1.5 text-[13px] text-slate-600">
                        {comment.text}
                      </p>
                      {comment._id &&
                        hasFeature("canModerateContent") && (
                          <button
                            type="button"
                            onClick={() =>
                              handleDeleteComment(comment._id)
                            }
                            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-700"
                          >
                            <Trash2 size={13} />
                            Delete comment
                          </button>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              {hasFeature("canUploadVideo") && (
                <button
                  onClick={() => {
                    setFormData({
                      title: selectedVideo.title,
                      description: selectedVideo.description || "",
                      type: pageType,
                      duration: selectedVideo.duration || "",
                    });
                    setView("update");
                  }}
                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition shadow-sm"
                >
                  <Edit size={16} />
                  Edit Video
                </button>
              )}
              {hasFeature("canModerateContent") && (
                <button
                  onClick={() => handleDelete(selectedVideo._id)}
                  className="flex items-center gap-2 text-red-600 bg-red-50 hover:bg-red-100 border border-red-100 px-5 py-2.5 rounded-xl text-sm font-semibold transition"
                >
                  <Trash2 size={16} />
                  Delete Video
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ================= FORM (UPLOAD / UPDATE) =================
  if (view === "upload" || view === "update") {
    const isUpdate = view === "update";

    return (
      <div className="flex items-start justify-center py-8 px-4 animate-in fade-in duration-300">
        <div className="bg-white border border-slate-100 p-8 rounded-2xl shadow-sm w-full max-w-xl">
          <h2 className="text-xl font-bold text-slate-800 mb-6 text-center">
            {isUpdate
              ? isShorts
                ? "Update Short"
                : "Update Video"
              : isShorts
                ? "Upload New Short"
                : "Upload New Video"}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Title *
              </label>
              <input
                required
                placeholder="Enter video title"
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 transition-all"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Description
              </label>
              <textarea
                rows={3}
                placeholder="Enter description (optional)"
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 transition-all resize-none"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Type *
              </label>
              <select
                disabled
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:outline-none opacity-70"
                value={formData.type}
              >
                <option value="short">Short</option>
                <option value="long">Long</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Duration (seconds)
              </label>
              <input
                type="number"
                placeholder="e.g. 120"
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 transition-all"
                value={formData.duration}
                onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                {isUpdate ? "Replace Video (optional)" : "Video File *"}
              </label>
              <input
                type="file"
                accept="video/*"
                onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 text-sm
                           file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm 
                           file:bg-blue-50 file:text-blue-600 hover:file:bg-blue-100 file:font-medium file:cursor-pointer"
              />
            </div>

            <div className="flex gap-3 pt-2">
              {hasFeature("canUploadVideo") && (
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 rounded-xl font-semibold text-sm transition flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 shadow-sm"
                >
                  {submitting && <Loader2 size={16} className="animate-spin" />}
                  {submitting
                    ? isUpdate
                      ? "Updating..."
                      : "Uploading..."
                    : isUpdate
                      ? "Update Video"
                      : isShorts
                        ? "Upload Short"
                        : "Upload Video"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setView("list");
                }}
                className="flex-1 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-xl font-medium text-sm transition"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ================= LIST VIEW =================
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <PageHeader
        title={isShorts ? "Shorts Management" : "Video Management"}
        subtitle={`${videos.length} ${isShorts ? "shorts" : "videos"} total`}
      >
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:w-auto">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search by title, user, email, channel..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:w-72 pl-9 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter videos by upload date"
            className="w-full sm:w-auto py-2.5 px-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 transition-all"
          >
            <option value="all">All uploads</option>
            <option value="today">Today</option>
            <option value="week">Last 7 days</option>
            <option value="month">Last 30 days</option>
          </select>
        </div>
      </PageHeader>

      {error && (
        <div className="bg-red-50 border border-red-100 text-red-600 p-4 rounded-2xl text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summaryStats.map(({ label, value, icon: Icon, color }) => (
          <div
            key={label}
            className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className={`rounded-xl p-2.5 ${color}`}>
                <Icon size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-400">{label}</p>
                <p className="text-xl font-bold text-slate-800">{value}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="rounded-2xl border border-slate-100 bg-white py-14 text-center text-slate-400">
            <Loader2
              size={24}
              className="mx-auto animate-spin text-blue-500"
            />
            <p className="mt-2 text-sm">Loading videos...</p>
          </div>
        ) : filteredVideos.length === 0 ? (
          <div className="rounded-2xl border border-slate-100 bg-white py-14 text-center text-slate-400">
            <p>No videos found</p>
            <p className="mt-1 text-[12px]">
              {search || dateFilter !== "all"
                ? "Try a different search or date filter"
                : "Start by uploading a new video"}
            </p>
          </div>
        ) : (
          filteredVideos.map((row) => {
            const thumbSrc = row.thumbnail
              ? row.thumbnail.startsWith("http")
                ? row.thumbnail
                : `${MEDIA_BASE}/${row.thumbnail}`
              : null;
            const videoSrc = row.videoUrl?.startsWith("http")
              ? row.videoUrl
              : `${MEDIA_BASE}/${row.videoUrl}`;

            return (
              <article
                key={row._id}
                className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
              >
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVideo(row);
                      setView("player");
                    }}
                    className="relative h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-slate-100"
                  >
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={row.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <video
                        src={videoSrc}
                        muted
                        className="h-full w-full object-cover"
                      />
                    )}
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90">
                        <Play size={14} className="text-slate-800" />
                      </span>
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">
                      {row.title}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock size={11} />
                      {formatDuration(row.duration)}
                      <span>·</span>
                      {row.category?.name || "—"}
                    </p>
                    <p className="mt-2 truncate text-[12px] text-slate-500">
                      {row.uploadedBy?.name || "Unknown user"}
                    </p>
                    {row.channel && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600">
                        <Tv size={11} />
                        {row.channel.name || row.channel.handle}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 divide-x divide-slate-100 rounded-xl border border-slate-100 bg-slate-50">
                  {[
                    { label: "Views", value: row.views || 0, icon: Eye },
                    {
                      label: "Likes",
                      value: row.likesCount || 0,
                      icon: Heart,
                    },
                    {
                      label: "Comments",
                      value: row.comments?.length || 0,
                      icon: MessageCircle,
                    },
                  ].map(({ label, value, icon: Icon }) => (
                    <div
                      key={label}
                      className="flex items-center justify-center gap-1.5 px-2 py-2.5"
                    >
                      <Icon size={13} className="text-slate-400" />
                      <span className="text-[11px] text-slate-500">{label}</span>
                      <span className="text-xs font-semibold text-slate-700">
                        {value}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-400">
                    {formatDateTime(row.createdAt)}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVideo(row);
                        setView("player");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-600"
                    >
                      <Eye size={14} />
                      View
                    </button>
                    {hasFeature("canUploadVideo") && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedVideo(row);
                          setFormData({
                            title: row.title,
                            description: row.description || "",
                            type: pageType,
                            duration: row.duration || "",
                          });
                          setView("update");
                        }}
                        className="rounded-lg bg-cyan-50 p-2 text-cyan-600"
                        title="Edit"
                      >
                        <Edit size={14} />
                      </button>
                    )}
                    {hasFeature("canModerateContent") && (
                      <button
                        type="button"
                        onClick={() => handleDelete(row._id)}
                        className="rounded-lg bg-red-50 p-2 text-red-500"
                        title="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-100 bg-white shadow-sm">
        <DataTable
          columns={columns}
          data={filteredVideos}
          progressPending={loading}
          progressComponent={
            <div className="py-14 text-center text-slate-400 text-sm flex flex-col items-center gap-2">
              <Loader2 size={24} className="animate-spin text-blue-500" />
              Loading videos...
            </div>
          }
          pagination
          paginationPerPage={PAGINATION_PER_PAGE}
          paginationRowsPerPageOptions={PAGINATION_OPTIONS}
          customStyles={contentTableStyles}
          responsive
          highlightOnHover
          pointerOnHover={false}
          noDataComponent={
            <div className="py-14 text-center text-slate-400 text-sm">
              <p>No videos found</p>
              <p className="mt-1 text-[12px]">
                {search || dateFilter !== "all"
                  ? "Try a different search or date filter"
                  : "Start by uploading a new video"}
              </p>
            </div>
          }
          onRowClicked={(row) => {
            setSelectedVideo(row);
            setView("player");
          }}
        />
      </div>
    </div>
  );
}