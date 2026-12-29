jest.mock("../models/Videomodel", () => ({
  findById: jest.fn(),
}));
jest.mock("../models/usermodel", () => ({}));
jest.mock("../models/Channel/ChannelModel", () => ({}));
jest.mock("../models/CategoryModel/category.model", () => ({}));
jest.mock("../utils/mediaDuration", () => ({
  getVideoDuration: jest.fn(),
}));
jest.mock("../utils/b2Storage", () => ({
  getB2Client: jest.fn(),
  getB2Config: jest.fn(),
  getPublicUrl: jest.fn(),
}));
jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn(),
}));
jest.mock("../controller/userVideoController", () => ({
  resolveCategory: jest.fn(),
}));
jest.mock("../utils/videoCatalogCache", () => ({
  cacheVideoCatalog: jest.fn(),
  invalidateVideoCatalogCache: jest.fn(),
  VIDEO_CATALOG_CACHE_TTL_SECONDS: 900,
}));
jest.mock("../../../services/caching", () => ({
  invalidateCache: jest.fn(),
}));

const Video = require("../models/Videomodel");
const {
  invalidateVideoCatalogCache,
} = require("../utils/videoCatalogCache");
const { invalidateCache } = require("../../../services/caching");
const {
  deleteCommentAsAdmin,
} = require("../controller/videoController");

function createResponse() {
  const response = {
    status: jest.fn(),
    json: jest.fn(),
  };
  response.status.mockReturnValue(response);
  return response;
}

describe("admin comment deletion", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("deletes the selected comment and invalidates related caches", async () => {
    const videoId = "64b000000000000000000002";
    const commentId = "64b000000000000000000003";
    const video = {
      comments: [
        { _id: { toString: () => commentId }, text: "Delete me" },
        { _id: { toString: () => "64b000000000000000000004" }, text: "Keep" },
      ],
      save: jest.fn().mockResolvedValue(undefined),
    };
    Video.findById.mockResolvedValue(video);
    const req = { params: { videoId, commentId } };
    const res = createResponse();

    await deleteCommentAsAdmin(req, res);

    expect(video.comments).toHaveLength(1);
    expect(video.comments[0].text).toBe("Keep");
    expect(video.save).toHaveBeenCalledTimes(1);
    expect(invalidateCache).toHaveBeenCalledWith(
      `video-comments:${videoId}`,
    );
    expect(invalidateVideoCatalogCache).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
