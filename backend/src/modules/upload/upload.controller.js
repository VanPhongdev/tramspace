import { v2 as cloudinary } from 'cloudinary';

export const getSignatureHandler = (req, res, next) => {
  try {
    const folder = req.query.folder;
    const ALLOWED_FOLDERS = ['tramspace/avatars', 'tramspace/covers', 'tramspace/posts'];

    if (!ALLOWED_FOLDERS.includes(folder)) {
      return res.status(400).json({
        success: false,
        message: 'Thư mục upload không hợp lệ. Chỉ chấp nhận: tramspace/avatars, tramspace/covers, tramspace/posts'
      });
    }

    const timestamp = Math.round(new Date().getTime() / 1000);

    const signature = cloudinary.utils.api_sign_request({
      timestamp: timestamp,
      folder: folder,
    }, process.env.CLOUDINARY_API_SECRET);

    res.json({
      success: true,
      data: {
        signature,
        timestamp,
        cloudName: process.env.CLOUDINARY_CLOUD_NAME,
        apiKey: process.env.CLOUDINARY_API_KEY,
        folder
      }
    });
  } catch (err) {
    next(err);
  }
}
