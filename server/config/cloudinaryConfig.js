import { v2 as cloudinary } from 'cloudinary';
import dotenv from 'dotenv';
import streamifier from 'streamifier';

dotenv.config();

// Cloudinary Configuration
const cloudinaryConfig = {
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || null,
  api_key: process.env.CLOUDINARY_API_KEY || null,
  api_secret: process.env.CLOUDINARY_API_SECRET || null,
};

// Check if Cloudinary is configured
const isCloudinaryConfigured = !!(
  cloudinaryConfig.cloud_name &&
  cloudinaryConfig.api_key &&
  cloudinaryConfig.api_secret
);

// Initialize Cloudinary if configured
if (isCloudinaryConfigured) {
  cloudinary.config({
    cloud_name: cloudinaryConfig.cloud_name,
    api_key: cloudinaryConfig.api_key,
    api_secret: cloudinaryConfig.api_secret,
    secure: true, // Use HTTPS
  });
  
  console.log('✅ Cloudinary configured successfully!');
  console.log(`   Cloud Name: ${cloudinaryConfig.cloud_name}`);
  console.log(`   API Key: ${cloudinaryConfig.api_key.substring(0, 4)}...`);
} else {
  console.log('⚠️  Cloudinary not configured - using local storage');
  console.log('   To enable Cloudinary, set these environment variables:');
  console.log('   - CLOUDINARY_CLOUD_NAME');
  console.log('   - CLOUDINARY_API_KEY');
  console.log('   - CLOUDINARY_API_SECRET');
}

// Helper function to upload to Cloudinary
export const uploadToCloudinary = (fileBuffer, options = {}) => {
  if (!isCloudinaryConfigured) {
    throw new Error('Cloudinary is not configured');
  }

  return new Promise((resolve, reject) => {
    try {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          resource_type: 'auto', // auto-detect image/video/raw
          folder: 'chat-app',
          use_filename: true,
          unique_filename: true,
          overwrite: false,
          ...options
        },
        (error, result) => {
          if (error) {
            console.error('Cloudinary upload error:', error);
            reject(error);
          } else {
            console.log('✅ Cloudinary upload successful:', result.secure_url);
            resolve(result);
          }
        }
      );

      // Convert buffer to stream using streamifier
      const stream = streamifier.createReadStream(fileBuffer);
      stream.pipe(uploadStream);
    } catch (error) {
      console.error('Upload stream error:', error);
      reject(error);
    }
  });
};

// Helper function to generate thumbnail URL
export const getCloudinaryThumbnail = (publicId, resourceType = 'image') => {
  if (!isCloudinaryConfigured || !publicId) {
    return null;
  }

  return cloudinary.url(publicId, {
    resource_type: resourceType,
    width: 300,
    height: 300,
    crop: 'fill',
    quality: 'auto',
    format: 'jpg'
  });
};

// Helper function to delete from Cloudinary
export const deleteFromCloudinary = async (publicId, resourceType = 'image') => {
  if (!isCloudinaryConfigured || !publicId) {
    return null;
  }

  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType
    });
    console.log('✅ Cloudinary deletion successful:', publicId);
    return result;
  } catch (error) {
    console.error('Cloudinary deletion error:', error);
    throw error;
  }
};

// Helper function to get optimized image URL
export const getOptimizedImageUrl = (url, options = {}) => {
  if (!isCloudinaryConfigured) {
    return url; // Return original URL if not using Cloudinary
  }

  // If URL is a Cloudinary URL, apply transformations
  if (url && url.includes('cloudinary.com')) {
    const defaultOptions = {
      quality: 'auto',
      fetch_format: 'auto',
      ...options
    };
    return cloudinary.url(url, defaultOptions);
  }

  return url;
};

export { cloudinary, isCloudinaryConfigured, cloudinaryConfig };
export default cloudinary;

