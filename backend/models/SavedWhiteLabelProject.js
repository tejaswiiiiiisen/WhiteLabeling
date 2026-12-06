const mongoose = require('mongoose');

const rulesSchema = new mongoose.Schema(
  {
    find: { type: String, default: '' },
    replace: { type: String, default: '' },
  },
  { _id: false }
);

const projectSchema = new mongoose.Schema(
  {
    projectName: { type: String, default: 'WhiteLabel Project' },
    targetUrl: { type: String, required: true },
    customDomain: { type: String, default: 'proxy.macenza.io' },
    subdomain: { type: String, default: '' },
    branding: {
      primaryColor: { type: String, default: '#2563EB' },
      secondaryColor: { type: String, default: '#1E40AF' },
      logoUrl: { type: String, default: '' },
      brandName: { type: String, default: '' },
      faviconUrl: { type: String, default: '' },
    },
    cssOverrides: { type: String, default: '' },
    findReplaceRules: { type: [rulesSchema], default: [] },
    status: { type: String, enum: ['Active', 'Draft', 'deployed'], default: 'Active' },
    clientName: { type: String, default: 'Apex Enterprises' },
    brandName: { type: String, default: '' },
    logoUrl: { type: String, default: '' },
    faviconUrl: { type: String, default: '' },
    primaryColor: { type: String, default: '#2563EB' },
    secondaryColor: { type: String, default: '#1E40AF' },
    customCss: { type: String, default: '' },
    customJs: { type: String, default: '' },
    toggles: {
      autoTheme: { type: Boolean, default: true },
      hideFooter: { type: Boolean, default: false },
      hideHeader: { type: Boolean, default: false },
    },
    renderedHtml: { type: String, default: '' },
    configId: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

projectSchema.virtual('id').get(function () {
  return this._id.toHexString();
});

module.exports =
  mongoose.models.SavedWhiteLabelProject ||
  mongoose.model('SavedWhiteLabelProject', projectSchema);
