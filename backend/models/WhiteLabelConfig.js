const defaultMongoose = require('mongoose');
const TenantBranding = require('./TenantBranding');

function getMongoose() {
  return TenantBranding.getActiveMongoose ? TenantBranding.getActiveMongoose() : defaultMongoose;
}

const findAndReplaceRuleSchema = new defaultMongoose.Schema({
  findText: { type: String, required: true, trim: true },
  replaceWith: { type: String, default: '', trim: true },
  description: { type: String, default: '' },
});

const brandingSchema = new defaultMongoose.Schema({
  brandName: { type: String, default: '', trim: true },
  logoUrl: { type: String, default: '', trim: true },
  faviconUrl: { type: String, default: '', trim: true },
  primaryColor: { type: String, default: '#2563EB', trim: true },
  secondaryColor: { type: String, default: '#1E40AF', trim: true },
  autoThemeColors: { type: Boolean, default: true },
  hideFooter: { type: Boolean, default: false },
  hideHeader: { type: Boolean, default: false },
  customCss: { type: String, default: '' },
  customJs: { type: String, default: '' },
});

const whiteLabelConfigSchema = new defaultMongoose.Schema(
  {
    clientId: { type: defaultMongoose.Schema.Types.Mixed, default: null, index: true },
    clientName: { type: String, default: 'Client', trim: true },
    clientEmail: { type: String, default: '', trim: true },
    projectName: { type: String, required: true, default: 'HRMS Project', trim: true },
    targetSourceUrl: { type: String, required: true, trim: true },
    whiteLabelDomain: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    branding: { type: brandingSchema, default: () => ({}) },
    findAndReplace: { type: [findAndReplaceRuleSchema], default: [] },
    status: {
      type: String,
      enum: ['Active', 'Pending DNS', 'Paused'],
      default: 'Pending DNS',
      index: true,
    },
    cnameTarget: { type: String, default: 'proxy.macenza.io' },
    dnsTxtRecord: {
      type: String,
      default: () => 'macenza-verify=wl-' + Math.random().toString(36).substring(2, 10),
    },
    deployedAt: { type: Date, default: null },
    stats: {
      totalVisits: { type: Number, default: 0 },
      lastVisitedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

function getModel() {
  const m = getMongoose();
  if (m.models && m.models.WhiteLabelConfig) {
    return m.models.WhiteLabelConfig;
  }
  return m.model('WhiteLabelConfig', whiteLabelConfigSchema);
}

const WhiteLabelConfig = new Proxy(function () {}, {
  get(target, prop) {
    const model = getModel();
    const val = model[prop];
    if (typeof val === 'function') {
      return val.bind(model);
    }
    return val;
  },
  apply(target, thisArg, args) {
    return Reflect.apply(getModel(), thisArg, args);
  },
  construct(target, args) {
    const ModelClass = getModel();
    return new ModelClass(...args);
  },
});

module.exports = WhiteLabelConfig;
