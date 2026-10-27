import "./rhu-management.css";
import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  MapPin, 
  Plus, 
  Search, 
  X, 
  ArrowRight, 
  CheckSquare,
  Square,
  AlertCircle,
  Pencil
} from 'lucide-react';


// Import Firebase Firestore modules from your project setup
import { db } from '../../firebase-config';
import { notify } from '../../utils/notify';
import { collection, getDocs, doc, writeBatch } from 'firebase/firestore';

// Complete list of 51 barangays matching your exact Firestore document string conventions
const ALL_BARANGAYS = [
  "Anilao", "Atlag", "Babatnin", "Bagna", "Bagong Bayan", 
  "Balayong", "Balite", "Bangkal", "Barihan", "Bulihan", 
  "Bungahan", "Caingin", "Calero", "Caliligawan", "Canalate", 
  "Caniogan", "Catmon", "Cofradia", "Dakila", "Guinhawa", 
  "Liang", "Ligas", "Longos", "Look 1st", "Look 2nd", 
  "Lugam", "Mabolo", "Mambog", "Masile", "Matimbo", 
  "Mojon", "Namayan", "Niugan", "Pamarawan", "Panasahan", 
  "Pinagbakahan", "S. Bata", "S. Matanda", "San Agustin", "San Gabriel", 
  "San Juan", "San Pablo", "San Vicente", "Santisima Trinidad", "Sto. Cristo", 
  "Sto. Nino", "Sto. Rosario", "Santor", "Santiago", "Taal", 
  "Tikay"
];

// RHU Management tab: add RHUs, edit them, and move barangays so each belongs to one RHU
export default function RhuManagement() {
  const [rhuData, setRhuData] = useState([]); 
  const [loading, setLoading] = useState(true);

  // Modal & Form State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newRhuId, setNewRhuId] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [selectedBarangays, setSelectedBarangays] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [addError, setAddError] = useState('');

  // Edit modal state
  const [editRhuId, setEditRhuId] = useState(null);
  const [editSelected, setEditSelected] = useState([]);
  const [editLocation, setEditLocation] = useState('');
  const [editInitialLocation, setEditInitialLocation] = useState('');

  // Confirmation dialog for moves / releases: { title, moves, releases, commit }
  const [pendingSave, setPendingSave] = useState(null);

  // Detail view state
  const [viewRHUId, setViewRHUId] = useState(null);
  const viewedRHU = rhuData.find((item) => item.id === viewRHUId) || null;

  // 1. Fetch RHU documents from Firestore collection
  const fetchRhuData = async () => {
    try {
      setLoading(true);
      const querySnapshot = await getDocs(collection(db, "rhu"));
      const rhus = [];
      querySnapshot.forEach((docSnap) => {
        rhus.push({
          id: docSnap.id,
          ...docSnap.data()
        });
      });
      setRhuData(rhus);
    } catch (error) {
      console.error("Error fetching RHUs from Firestore:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRhuData();
  }, []);

  // Helper to safely format location whether it's a Firestore GeoPoint, string, or empty
  const formatLocation = (loc) => {
    if (!loc) return 'No location set';
    
    // Handles Firestore GeoPoint objects ({ _lat, _long } or { latitude, longitude })
    if (typeof loc === 'object') {
      const lat = loc.latitude ?? loc._lat;
      const lng = loc.longitude ?? loc._long;
      if (lat !== undefined && lng !== undefined) {
        return `[${lat}, ${lng}]`;
      }
      return JSON.stringify(loc);
    }

    return String(loc);
  };

  // Normalizer helper: strips accents, spaces, and special characters for 100% key match accuracy
  const normalizeKey = (str) => {
    if (!str || typeof str !== 'string') return '';
    return str
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "") // removes accents (e.g. ñ -> n)
      .replace(/[^a-z0-9]/g, "");     // removes dots, spaces, dashes
  };

  // 2. Map every barangay to its active Firestore RHU owner
  const getBarangayOwnerMap = () => {
    const map = {};
    rhuData.forEach((rhu) => {
      if (Array.isArray(rhu.barangays)) {
        rhu.barangays.forEach((b) => {
          const cleanKey = normalizeKey(b);
          if (cleanKey) {
            map[cleanKey] = rhu.id;
          }
        });
      }
    });
    return map;
  };

  const barangayOwnerMap = getBarangayOwnerMap();

  // checks / unchecks a barangay in the Add RHU form
  const handleToggleBarangay = (barangayName) => {
    if (selectedBarangays.includes(barangayName)) {
      setSelectedBarangays(selectedBarangays.filter((b) => b !== barangayName));
    } else {
      setSelectedBarangays([...selectedBarangays, barangayName]);
    }
  };

  // checks / unchecks a barangay in the Edit RHU form
  const handleToggleEditBarangay = (barangayName) => {
    setEditSelected((prev) =>
      prev.includes(barangayName) ? prev.filter((b) => b !== barangayName) : [...prev, barangayName]
    );
  };

  // Display label for an RHU: formal name when present, otherwise its document ID
  const rhuLabel = (id) => {
    const found = rhuData.find((r) => r.id === id);
    return found?.name || id;
  };

  // Document ID generated from the display name: "RHU 11" -> "rhu11"
  const generateRhuId = (name) => (name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

  // Always work from fresh Firestore data so stale UI state can't create duplicates
  const loadFreshRhus = async () => {
    const snap = await getDocs(collection(db, "rhu"));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  };

  // Shared save: validates, works out moves/releases, confirms if needed, then writes one batch
  // so every barangay ends up owned by exactly one RHU.
  const saveRhu = async ({ mode, targetId, name, barangays, location }) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const fresh = await loadFreshRhus();

      if (mode === 'add' && fresh.some((r) => r.id === targetId)) {
        setAddError(`${name} already exists. Use Edit on that RHU to change its barangays.`);
        return;
      }

      const target = fresh.find((r) => r.id === targetId);
      if (mode === 'edit' && !target) {
        notify("This RHU no longer exists. Please refresh the page.");
        await fetchRhuData();
        setEditRhuId(null);
        return;
      }

      // Keep any barangay already in this RHU that isn't in the master list, so it isn't dropped silently
      const masterKeys = new Set(ALL_BARANGAYS.map(normalizeKey));
      const extras = (target?.barangays || []).filter((b) => !masterKeys.has(normalizeKey(b)));
      const finalBarangays = [...barangays, ...extras];

      const selectedKeys = new Set(barangays.map(normalizeKey));
      const moves = [];
      const removals = {}; // other RHU id -> its new barangays array

      fresh.forEach((rhu) => {
        if (rhu.id === targetId || !Array.isArray(rhu.barangays)) return;
        const kept = rhu.barangays.filter((b) => !selectedKeys.has(normalizeKey(b)));
        if (kept.length !== rhu.barangays.length) {
          rhu.barangays
            .filter((b) => selectedKeys.has(normalizeKey(b)))
            .forEach((b) => moves.push({ barangay: b, from: rhu.name || rhu.id }));
          removals[rhu.id] = kept;
        }
      });

      const releases = mode === 'edit'
        ? (target.barangays || []).filter(
            (b) => masterKeys.has(normalizeKey(b)) && !selectedKeys.has(normalizeKey(b))
          )
        : [];

      const commit = async () => {
        setIsSaving(true);
        try {
          const batch = writeBatch(db);
          Object.entries(removals).forEach(([id, kept]) => {
            batch.update(doc(db, "rhu", id), { barangays: kept });
          });
          if (mode === 'add') {
            batch.set(doc(db, "rhu", targetId), { name, barangays: finalBarangays, location });
          } else {
            const update = { barangays: finalBarangays };
            if (location !== undefined) update.location = location;
            batch.update(doc(db, "rhu", targetId), update);
          }
          await batch.commit();
          await fetchRhuData();
          setPendingSave(null);
          setIsModalOpen(false);
          setEditRhuId(null);
          setNewRhuId('');
          setNewLocation('');
          setSelectedBarangays([]);
          setSearchTerm('');
        } catch (error) {
          console.error("Error saving RHU to Firestore:", error);
          notify("Failed to save changes. Nothing was changed. Please try again.");
        } finally {
          setIsSaving(false);
        }
      };

      if (mode === 'edit' && moves.length === 0 && releases.length === 0 && location === undefined
          && finalBarangays.length === (target.barangays || []).length) {
        setEditRhuId(null); // nothing changed
        return;
      }

      if (moves.length > 0 || releases.length > 0) {
        setPendingSave({ title: name, moves, releases, commit });
        return;
      }
      await commit();
    } catch (error) {
      console.error("Error preparing RHU save:", error);
      notify("Could not verify current RHU data. Nothing was changed. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  // 3. Add form submit: builds the RHU id from the name, then saves it through saveRhu
  const handleAddRhu = async (e) => {
    e.preventDefault();
    const name = newRhuId.trim().replace(/\s+/g, ' ');
    const id = generateRhuId(name);
    if (!id) {
      setAddError("Please enter a valid RHU name (e.g., RHU 11).");
      return;
    }
    setAddError('');

    await saveRhu({
      mode: 'add',
      targetId: id,
      name,
      barangays: selectedBarangays,
      location: newLocation.trim() || ''
    });
  };

  // opens the Edit modal with the RHU's current barangays pre-checked
  const openEdit = (rhu) => {
    const masterKeys = new Map(ALL_BARANGAYS.map((b) => [normalizeKey(b), b]));
    const current = (rhu.barangays || [])
      .map((b) => masterKeys.get(normalizeKey(b)))
      .filter(Boolean);
    const loc = typeof rhu.location === 'string' ? rhu.location : '';
    setEditSelected(current);
    setEditLocation(loc);
    setEditInitialLocation(loc);
    setSearchTerm('');
    setEditRhuId(rhu.id);
  };

  // Edit form submit: saves the changed barangays (and location, only if edited) through saveRhu
  const handleEditRhu = async (e) => {
    e.preventDefault();
    const rhu = rhuData.find((r) => r.id === editRhuId);
    if (!rhu) return;
    const locationChanged = editLocation.trim() !== editInitialLocation.trim();
    await saveRhu({
      mode: 'edit',
      targetId: rhu.id,
      name: rhu.name || rhu.id,
      barangays: editSelected,
      location: locationChanged ? editLocation.trim() : undefined
    });
  };

  // closes the Edit modal without saving
  const closeEdit = () => {
    setEditRhuId(null);
    setPendingSave(null);
    setSearchTerm('');
  };

  const filteredBarangays = ALL_BARANGAYS.filter((b) => 
    b.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="rhu-management-container">
      {/* Header Section */}
      <div className="rhu-header">
        <div>
          <h2>RHU & Barangay Scope Management</h2>
          <p>Add new RHU documents and manage assigned barangay jurisdictions.</p>
        </div>
        <button className="btn-primary" onClick={() => { setAddError(''); setIsModalOpen(true); }}>
          <Plus size={18} />
          Add New RHU
        </button>
      </div>

      {/* Grid of Existing RHU Documents */}
      <div className="rhu-grid">
        {loading ? (
          <p className="text-muted">Loading RHUs from Firestore...</p>
        ) : rhuData.length === 0 ? (
          <div className="empty-state">
            <Building2 size={40} className="empty-icon" />
            <p className="text-muted">No RHU documents found. Click "+ Add New RHU" to begin.</p>
          </div>
        ) : (
          rhuData.map((rhu) => (
            <div key={rhu.id} className="rhu-card">
              <div className="rhu-card-header">
                <span className="rhu-card-icon"><Building2 size={18} /></span>
                <h3>{rhu.name || rhu.id}</h3>
                <span className="badge">{rhu.barangays?.length || 0} Barangays</span>
              </div>

              <div className="rhu-card-preview">
                {rhu.barangays?.length > 0 ? (
                  <>
                    {rhu.barangays.slice(0, 4).map((b) => (
                      <span key={b} className="rhu-chip">{b}</span>
                    ))}
                    {rhu.barangays.length > 4 && (
                      <span className="rhu-chip rhu-chip--more">+{rhu.barangays.length - 4} more</span>
                    )}
                  </>
                ) : (
                  <span className="text-muted">No barangays assigned</span>
                )}
              </div>

              <div className="rhu-card-footer rhu-card-footer--actions">
                <button className="btn-text" onClick={() => openEdit(rhu)}>
                  <Pencil size={14} className="icon-inline" /> Edit
                </button>
                <button className="btn-text" onClick={() => setViewRHUId(rhu.id)}>
                  View Scope <ArrowRight size={14} className="icon-inline" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* View Scope Modal */}
      {viewedRHU && (
        <div className="rhu-modal-overlay" onClick={() => setViewRHUId(null)}>
          <div className="rhu-modal-content" role="dialog" aria-modal="true" aria-label="RHU scope details" onClick={(e) => e.stopPropagation()}>
            <div className="rhu-modal-header">
              <div className="rhu-modal-title-wrapper">
                <span className="modal-icon-badge">
                  <Building2 size={20} />
                </span>
                <div>
                  <h3>RHU Scope Details</h3>
                  <span className="modal-subtitle"><strong>{viewedRHU.name || viewedRHU.id}</strong></span>
                </div>
              </div>
              <button className="rhu-close-btn" onClick={() => setViewRHUId(null)} aria-label="Close">
                <X size={20} />
              </button>
            </div>

            <div className="rhu-modal-body-pad">
              {/* Barangays Scope Section */}
              <div className="barangay-scope-section">
                <div className="scope-section-header">
                  <h4>Assigned Barangays</h4>
                  <span className="badge-pill">{viewedRHU.barangays?.length || 0} Assigned</span>
                </div>

                <div className="tag-container-scrollable">
                  {viewedRHU.barangays?.length > 0 ? (
                    viewedRHU.barangays.map((b, idx) => (
                      <span key={idx} className="barangay-tag-pill">
                        <span className="dot-indicator"></span>
                        {b}
                      </span>
                    ))
                  ) : (
                    <div className="empty-scope-state">
                      <AlertCircle size={18} className="text-muted" />
                      <p className="text-muted">No barangays assigned to this RHU.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="rhu-modal-actions">
              <button className="btn-secondary" onClick={() => setViewRHUId(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add New RHU Modal */}
      {isModalOpen && (
        <div className="rhu-modal-overlay">
          <div className="rhu-modal-content rhu-modal-content--wide" role="dialog" aria-modal="true" aria-label="Add new rural health unit">
            <div className="rhu-modal-header">
              <h3>Add New Rural Health Unit</h3>
              <button type="button" className="rhu-close-btn" onClick={() => setIsModalOpen(false)} aria-label="Close">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAddRhu}>
              <div className="rhu-form-body">
              <div className="form-group">
                <label>RHU Name</label>
                <input
                  type="text"
                  placeholder="RHU 11"
                  value={newRhuId}
                  onChange={(e) => { setNewRhuId(e.target.value); setAddError(''); }}
                  className={addError ? 'input-error' : ''}
                  aria-invalid={addError ? 'true' : 'false'}
                  required
                />
                {addError && (
                  <p className="field-error" role="alert">
                    <AlertCircle size={14} className="icon-inline" /> {addError}
                  </p>
                )}
              </div>

              {/* Location / Coordinates Input */}
              <div className="form-group">
                <label>Location / Coordinates</label>
                <input 
                  type="text" 
                  placeholder="e.g., [14.839676 N, 120.812345 E]" 
                  value={newLocation} 
                  onChange={(e) => setNewLocation(e.target.value)} 
                />
              </div>

              <div className="form-group">
                <div className="barangay-select-header">
                  <label>Select Barangays ({selectedBarangays.length} selected)</label>
                  <div className="search-box">
                    <Search size={14} className="search-icon" />
                    <input 
                      type="text" 
                      placeholder="Search barangay..." 
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="search-input-sm"
                    />
                  </div>
                </div>
                <p className="help-text">
                  <AlertCircle size={14} className="icon-inline" /> 
                  Checking a barangay already assigned to another RHU will move it here. You will be asked to confirm before saving.
                </p>

                <div className="barangay-checkbox-grid">
                  {filteredBarangays.map((bName) => {
                    const isSelected = selectedBarangays.includes(bName);
                    const cleanKey = normalizeKey(bName);
                    const currentOwner = barangayOwnerMap[cleanKey];

                    return (
                      <div 
                        key={bName} 
                        className={`barangay-checkbox-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleToggleBarangay(bName)}
                      >
                        {isSelected ? (
                          <CheckSquare size={18} className="checkbox-icon checked" />
                        ) : (
                          <Square size={18} className="checkbox-icon" />
                        )}
                        <div className="barangay-info">
                          <span className="b-name">{bName}</span>
                          <span className={`b-current-tag ${isSelected ? 'will-reassign' : ''}`}>
                            {isSelected 
                              ? '➔ Moving here' 
                              : (currentOwner ? `Currently under: ${rhuLabel(currentOwner)}` : 'Unassigned')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              </div>

              <div className="rhu-modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={isSaving}>
                  {isSaving ? 'Saving...' : 'Save New RHU'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit RHU Modal */}
      {editRhuId && (() => {
        const editing = rhuData.find((r) => r.id === editRhuId);
        if (!editing) return null;
        const editTitle = editing.name || editing.id;
        return (
          <div className="rhu-modal-overlay">
            <div className="rhu-modal-content rhu-modal-content--wide" role="dialog" aria-modal="true" aria-label={`Edit ${editTitle}`}>
              <div className="rhu-modal-header">
                <h3>Edit {editTitle}</h3>
                <button type="button" className="rhu-close-btn" onClick={closeEdit} aria-label="Close">
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleEditRhu}>
                <div className="rhu-form-body">
                  <div className="form-group">
                    <label>Location / Coordinates</label>
                    <input
                      type="text"
                      placeholder={editInitialLocation ? '' : formatLocation(editing.location)}
                      value={editLocation}
                      onChange={(e) => setEditLocation(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <div className="barangay-select-header">
                      <label>Barangays ({editSelected.length} selected)</label>
                      <div className="search-box">
                        <Search size={14} className="search-icon" />
                        <input
                          type="text"
                          placeholder="Search barangay..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          className="search-input-sm"
                        />
                      </div>
                    </div>
                    <p className="help-text">
                      <AlertCircle size={14} className="icon-inline" />
                      Uncheck to release a barangay. Check one from another RHU to move it here. You will be asked to confirm.
                    </p>

                    <div className="barangay-checkbox-grid">
                      {filteredBarangays.map((bName) => {
                        const isSelected = editSelected.includes(bName);
                        const owner = barangayOwnerMap[normalizeKey(bName)];
                        const ownedHere = owner === editing.id;
                        let tag;
                        if (isSelected) {
                          tag = ownedHere ? 'Assigned here' : (owner ? `➔ Moving here from ${rhuLabel(owner)}` : '➔ Adding here');
                        } else {
                          tag = ownedHere ? 'Will be released' : (owner ? `Currently under: ${rhuLabel(owner)}` : 'Unassigned');
                        }
                        const changed = isSelected !== ownedHere;

                        return (
                          <div
                            key={bName}
                            className={`barangay-checkbox-item ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleToggleEditBarangay(bName)}
                          >
                            {isSelected ? (
                              <CheckSquare size={18} className="checkbox-icon checked" />
                            ) : (
                              <Square size={18} className="checkbox-icon" />
                            )}
                            <div className="barangay-info">
                              <span className="b-name">{bName}</span>
                              <span className={`b-current-tag ${changed ? 'will-reassign' : ''}`}>{tag}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="rhu-modal-actions">
                  <button type="button" className="btn-secondary" onClick={closeEdit}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary" disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Confirm moves / releases */}
      {pendingSave && (
        <div className="rhu-modal-overlay rhu-confirm-overlay">
          <div className="rhu-modal-content" role="dialog" aria-modal="true" aria-label="Confirm barangay changes">
            <div className="rhu-modal-header">
              <h3>Confirm changes to {pendingSave.title}</h3>
              <button type="button" className="rhu-close-btn" onClick={() => setPendingSave(null)} aria-label="Close">
                <X size={20} />
              </button>
            </div>
            <div className="rhu-modal-body-pad">
              {pendingSave.moves.length > 0 && (
                <div className="rhu-confirm-group">
                  <h4>Moved from another RHU</h4>
                  <ul>
                    {pendingSave.moves.map((m) => (
                      <li key={m.barangay}>{m.barangay}: {m.from} ➔ {pendingSave.title}</li>
                    ))}
                  </ul>
                </div>
              )}
              {pendingSave.releases.length > 0 && (
                <div className="rhu-confirm-group">
                  <h4>Released (will have no RHU until reassigned)</h4>
                  <ul>
                    {pendingSave.releases.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="rhu-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setPendingSave(null)} disabled={isSaving}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={pendingSave.commit} disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}