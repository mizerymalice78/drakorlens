/**
 * @typedef {Object} Drama
 * @property {string} slug
 * @property {string} title
 * @property {string} synopsis
 * @property {string} poster
 * @property {number} episode
 * @property {string} path
 * @property {string} updatedAt
 */

export const dramaKey = (slug) => `drama:${slug}`;
export const latestIndexKey = "index:latest";

