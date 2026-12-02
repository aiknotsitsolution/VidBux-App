jest.mock("../models/Videomodel", () => ({
  updateMany: jest.fn(),
}));
jest.mock("../models/Channel/ChannelModel", () => ({
  updateMany: jest.fn(),
}));
jest.mock("../models/usermodel", () => ({}));
jest.mock("../models/WatchSession", () => ({}));
jest.mock("../models/CategoryModel/category.model", () => ({
  find: jest.fn(),
}));
jest.mock("../models/CategoryModel/HashtagStats", () => ({
  findOne: jest.fn(),
  updateOne: jest.fn(),
  deleteOne: jest.fn(),
}));
jest.mock("../utils/imagekit", () => ({}));
jest.mock("../utils/mediaDuration", () => ({
  getVideoDuration: jest.fn(),
}));
jest.mock("../utils/notificationService", () => ({
  createNotification: jest.fn(),
  createBulkNotifications: jest.fn(),
}));
jest.mock("../services/auditEventService", () => ({
  logAuditEvent: jest.fn(),
}));
jest.mock("../services/trustScoreService", () => ({
  TRUST_RULES: {},
  changeTrustScore: jest.fn(),
}));
jest.mock("../services/socketService", () => ({
  emitHistoryUpdated: jest.fn(),
  emitViewCountUpdated: jest.fn(),
}));
jest.mock("../utils/videoVisibility", () => ({
  withVisibleVideoFilter: jest.fn(async (filter) => filter),
}));
jest.mock("../utils/videoCatalogCache", () => ({
  cacheVideoCatalog: jest.fn((_namespace, _key, _ttl, fetchFn) => fetchFn()),
  invalidateVideoCatalogCache: jest.fn(),
  VIDEO_CATALOG_CACHE_TTL_SECONDS: 900,
}));
jest.mock("../../../services/caching", () => ({
  cached: jest.fn((_key, _ttl, fetchFn) => fetchFn()),
  invalidateCache: jest.fn(),
}));

const Video = require("../models/Videomodel");
const Channel = require("../models/Channel/ChannelModel");
const categoryModel = require("../models/CategoryModel/category.model");
const HashtagStats = require("../models/CategoryModel/HashtagStats");
const { invalidateVideoCatalogCache } = require("../utils/videoCatalogCache");
const {
  updateCreativeCornerHashtag,
  deleteCreativeCornerHashtag,
} = require("../controller/userVideoController");

const categoryId = "creative-corner-category";

function createResponse() {
  const response = {
    status: jest.fn(),
    json: jest.fn(),
  };
  response.status.mockReturnValue(response);
  return response;
}

function mockCreativeCornerCategories() {
  const query = {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue([{ _id: categoryId }]),
  };
  categoryModel.find.mockReturnValue(query);
}

describe("Creative Corner hashtag admin actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreativeCornerCategories();
    Video.updateMany.mockResolvedValue({ modifiedCount: 2 });
    Channel.updateMany.mockResolvedValue({ modifiedCount: 1 });
    HashtagStats.updateOne.mockResolvedValue({ matchedCount: 1 });
    HashtagStats.deleteOne.mockResolvedValue({ deletedCount: 1 });
  });

  test("renames a hashtag in Creative Corner videos, channels, and stats", async () => {
    HashtagStats.findOne.mockImplementation(({ hashtag }) =>
      Promise.resolve(
        hashtag === "travel" ? { hashtag: "travel", isGraduated: false } : null,
      ),
    );
    const response = createResponse();

    await updateCreativeCornerHashtag(
      { params: { hashtag: "Travel" }, body: { hashtag: "#Nature" } },
      response,
    );

    expect(Video.updateMany).toHaveBeenCalledWith(
      { isCreativeCorner: true, hashtags: "travel" },
      { $set: { "hashtags.$[tag]": "nature" } },
      { arrayFilters: [{ tag: "travel" }] },
    );
    expect(Channel.updateMany).toHaveBeenCalledWith(
      { category: { $in: [categoryId] }, hashtags: "travel" },
      { $set: { "hashtags.$[tag]": "nature" } },
      { arrayFilters: [{ tag: "travel" }] },
    );
    expect(HashtagStats.updateOne).toHaveBeenCalledWith(
      { hashtag: "travel" },
      {
        $set: expect.objectContaining({
          hashtag: "nature",
          updatedAt: expect.any(Date),
        }),
      },
    );
    expect(invalidateVideoCatalogCache).toHaveBeenCalled();
    expect(response.json).toHaveBeenCalledWith({
      success: true,
      data: { hashtag: "nature" },
    });
  });

  test("deletes a hashtag from Creative Corner content and stats", async () => {
    HashtagStats.findOne.mockResolvedValue({
      hashtag: "travel",
      isGraduated: false,
    });
    const response = createResponse();

    await deleteCreativeCornerHashtag(
      { params: { hashtag: "#Travel" } },
      response,
    );

    expect(Video.updateMany).toHaveBeenCalledWith(
      { isCreativeCorner: true, hashtags: "travel" },
      { $pull: { hashtags: "travel" } },
    );
    expect(Channel.updateMany).toHaveBeenCalledWith(
      { category: { $in: [categoryId] }, hashtags: "travel" },
      { $pull: { hashtags: "travel" } },
    );
    expect(HashtagStats.deleteOne).toHaveBeenCalledWith({
      hashtag: "travel",
    });
    expect(invalidateVideoCatalogCache).toHaveBeenCalled();
    expect(response.json).toHaveBeenCalledWith({
      success: true,
      message: "Hashtag deleted successfully.",
    });
  });

  test("does not allow modifying a hashtag that has graduated to a category", async () => {
    HashtagStats.findOne.mockResolvedValue({
      hashtag: "travel",
      isGraduated: true,
    });
    const response = createResponse();

    await deleteCreativeCornerHashtag(
      { params: { hashtag: "travel" } },
      response,
    );

    expect(response.status).toHaveBeenCalledWith(409);
    expect(Video.updateMany).not.toHaveBeenCalled();
    expect(HashtagStats.deleteOne).not.toHaveBeenCalled();
  });
});
