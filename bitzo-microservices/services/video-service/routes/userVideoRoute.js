const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const User = require("../models/usermodel");
const {
  getAllVideos,
  getVideoById,
  addView,
  likeVideo,
  dislikeVideo,
  getVideoInteraction,
  deleteComment,
  editComment,
  addComment,
  getComments,
  deleteChannel,
  getvideosByChannel,
  getChannelById,
  getChannels,
  getSubscribedChannels,
  getUserWatchHistory,
  saveToWatchHistory,
  removeFromWatchHistory,
  clearWatchHistory,
  getUserLikedVideos,
  getUserWatchLaterVideos,
  getUserUploadedVideos,
  createChannel,
  updateChannel,
  subscribeChannel,
  uploadVideo,
  recommendedVideos,
  getRelatedVideos,
  trendingVideos,
  LatestVideos,
  trendingShorts,
  topShorts,
  HistoricalVideos,
  getSubscribedVideos,
  LikedVideos,
  WatchLaterVideos,
  RemoveFromWatchLater,
  addToWatchLater,
  searchVideos,
  getSearchHints,
  getCreativeCornerHashtagStats,
  updateCreativeCornerHashtag,
  deleteCreativeCornerHashtag,
} = require("../controller/userVideoController");
const { imageUpload } = require("../middlewares/multer");
const isAuthenticated = require("../middlewares/isAuthenticated");
const optionalAuth = require("../middlewares/optionalAuth");
const { viewLimiter } = require("../middlewares/rateLimit");
const upload = require("../middlewares/multer");
const uploadToBackblaze = require("../middlewares/blazerMiddlware");
const {
  abortMultipartUpload,
  completeMultipartUpload,
  getPartUploadUrl,
  initiateMultipartUpload,
  resumeMultipartUpload,
} = require("../controller/multipartVideoUploadController");
const requireAdmin = require("../middlewares/requireAdmin");
const internalServiceAuth = require("../middlewares/internalServiceAuth");
const { deleteAccountContent } = require("../controller/userVideoController");
router.delete("/account-content", internalServiceAuth, deleteAccountContent);

router.post(
  "/createchannel",
  isAuthenticated,
  imageUpload.fields([
    { name: "channelImage", maxCount: 1 },
    { name: "channelBanner", maxCount: 1 },
  ]),
  createChannel,
);

router.post(
  "/upload/:channelId",
  isAuthenticated,
  uploadToBackblaze,
  uploadVideo,
);
router.post(
  "/upload/:channelId/multipart/initiate",
  isAuthenticated,
  initiateMultipartUpload,
);
router.post(
  "/upload/:channelId/multipart/:videoId/part",
  isAuthenticated,
  getPartUploadUrl,
);
router.get(
  "/upload/:channelId/multipart/:videoId",
  isAuthenticated,
  resumeMultipartUpload,
);
router.post(
  "/upload/:channelId/multipart/:videoId/complete",
  isAuthenticated,
  completeMultipartUpload,
);
router.delete(
  "/upload/:channelId/multipart/:videoId",
  isAuthenticated,
  abortMultipartUpload,
);
router.get("/channel", isAuthenticated, getChannels);
router.get("/subscribed-channels", isAuthenticated, getSubscribedChannels);
router.get("/history", isAuthenticated, getUserWatchHistory);
router.post("/history/:videoId", isAuthenticated, saveToWatchHistory);
router.delete("/history", isAuthenticated, clearWatchHistory);
router.delete("/history/:videoId", isAuthenticated, removeFromWatchHistory);
// DEPRECATED: /liked-videos is dead code (no frontend consumer). Use /liked instead.
router.get("/liked-videos", isAuthenticated, getUserLikedVideos);
router.get("/watch-later", isAuthenticated, getUserWatchLaterVideos);
router.get("/my-videos", isAuthenticated, getUserUploadedVideos);
router.get(
  "/admin/creative-corner/hashtag-stats",
  requireAdmin,
  getCreativeCornerHashtagStats,
);
router.put(
  "/admin/creative-corner/hashtags/:hashtag",
  requireAdmin,
  updateCreativeCornerHashtag,
);
router.delete(
  "/admin/creative-corner/hashtags/:hashtag",
  requireAdmin,
  deleteCreativeCornerHashtag,
);
router.put(
  "/channel/:id",
  isAuthenticated,
  imageUpload.fields([
    { name: "channelImage", maxCount: 1 },
    { name: "channelBanner", maxCount: 1 },
  ]),
  updateChannel,
);
router.get("/channel/:id", optionalAuth, getChannelById);
router.get("/channel/:id/videos", optionalAuth, getvideosByChannel);
router.delete("/channel/:id", isAuthenticated, deleteChannel);

router.get("/recommended", optionalAuth, recommendedVideos);
router.get("/trending", optionalAuth, trendingVideos);
router.get("/latest", optionalAuth, LatestVideos);
router.get("/subscriptions", isAuthenticated, getSubscribedVideos);
router.get("/trending-shorts", optionalAuth, trendingShorts);
router.get("/top-shorts", optionalAuth, topShorts);
// router.get("/history", isAuthenticated, HistoricalVideos);
router.get("/", isAuthenticated, getAllVideos);
router.get("/liked", isAuthenticated, LikedVideos);
router.post("/subscribe/:channelId", isAuthenticated, subscribeChannel);
router.post("/block/:channelId", isAuthenticated, async (req, res) => {
  try {
    const { channelId } = req.params;
    const userId = req.user?.id || req.user?.userId || req.user?._id;
    if (!mongoose.Types.ObjectId.isValid(channelId)) {
      return res.status(400).json({ success: false, message: "Invalid channel ID." });
    }
    await User.findByIdAndUpdate(userId, { $addToSet: { blockedChannels: channelId } });
    return res.status(200).json({ success: true, blocked: true });
  } catch (error) {
    console.error("[block] Failed to block creator:", error);
    return res.status(500).json({ success: false, message: "Failed to block creator." });
  }
});

router.get("/search", isAuthenticated, searchVideos);
router.get("/search/hints", getSearchHints);
// Watch Later (jo aapne diya tha)
router.delete("/watch-later/:videoId", isAuthenticated, RemoveFromWatchLater);
router.post("/watch-later/:videoId", isAuthenticated, addToWatchLater);
router.get("/:id/related", optionalAuth, getRelatedVideos);
router.get("/:id", optionalAuth, getVideoById);
router.post("/:videoId/view", viewLimiter, isAuthenticated, addView);
router.post("/:videoId/like", isAuthenticated, likeVideo);
router.post("/:videoId/dislike", isAuthenticated, dislikeVideo);
router.get("/:videoId/interaction", getVideoInteraction);
router.patch("/:videoId/comment/:commentId", isAuthenticated, editComment);
router.delete("/:videoId/comment/:commentId", isAuthenticated, deleteComment);
router.post("/:videoId/comment", isAuthenticated, addComment);
router.get("/:videoId/comments", getComments);

module.exports = router;
