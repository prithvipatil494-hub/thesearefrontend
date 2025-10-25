import React, { useState, useEffect, useRef } from 'react';
import { MapPin, Download, Map, ArrowLeft, Trash2, Navigation, X, Users, Copy, Check } from 'lucide-react';
import io from 'socket.io-client';
import './App.css';

// ⚠️ IMPORTANT: Configure your backend URL here
const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'https://thesearebackend.onrender.com';

export default function LocationTracker() {
  // State Management
  const [showMap, setShowMap] = useState(false);
  const [position, setPosition] = useState(null);
  const [recording, setRecording] = useState(false);
  const [pathData, setPathData] = useState([]);
  const [trackingData, setTrackingData] = useState([]);
  const [speed, setSpeed] = useState(0);
  const [showInfo, setShowInfo] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [accuracy, setAccuracy] = useState(0);
  const [optimizeMode, setOptimizeMode] = useState(false);
  const [destination, setDestination] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [myTrackId, setMyTrackId] = useState('');
  const [sharingLocation, setSharingLocation] = useState(false);
  const [trackingMode, setTrackingMode] = useState(false);
  const [friendTrackId, setFriendTrackId] = useState('');
  const [friendPosition, setFriendPosition] = useState(null);
  const [showEnterIdModal, setShowEnterIdModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  
  // Refs
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const polylineRef = useRef(null);
  const watchIdRef = useRef(null);
  const recordingRef = useRef(false);
  const destinationMarkerRef = useRef(null);
  const routeLineRef = useRef(null);
  const friendMarkerRef = useRef(null);
  const friendPolylineRef = useRef(null);
  const locationUpdateIntervalRef = useRef(null);
  const socketRef = useRef(null);

  // Initialize Socket.IO connection
  useEffect(() => {
    console.log('🔌 Connecting to backend:', BACKEND_URL);
    
    socketRef.current = io(BACKEND_URL, {
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 5
    });
    
    socketRef.current.on('connect', () => {
      console.log('✅ Connected to backend server');
      setSocketConnected(true);
    });
    
    socketRef.current.on('disconnect', () => {
      console.log('❌ Disconnected from backend server');
      setSocketConnected(false);
    });
    
    socketRef.current.on('connect_error', (error) => {
      console.error('❌ Connection error:', error);
      setSocketConnected(false);
    });
    
    socketRef.current.on('error', (error) => {
      console.error('Socket error:', error);
    });
    
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  // Generate Track ID on mount
  useEffect(() => {
    const generateTrackId = async () => {
      try {
        const response = await fetch(`${BACKEND_URL}/api/track/generate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          }
        });
        
        if (!response.ok) {
          throw new Error('Failed to generate track ID from server');
        }
        
        const data = await response.json();
        console.log('📍 Track ID generated:', data.trackId);
        setMyTrackId(data.trackId);
      } catch (error) {
        console.error('Error generating track ID from backend:', error);
        // Fallback to local generation
        const fallbackId = 'TRK-' + Math.random().toString(36).substr(2, 9).toUpperCase();
        console.log('📍 Using fallback Track ID:', fallbackId);
        setMyTrackId(fallbackId);
      }
    };

    generateTrackId();

    // Load Leaflet CSS
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css';
    document.head.appendChild(link);

    // Load Leaflet JS
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js';
    script.async = true;
    script.onload = () => {
      console.log('🗺️ Leaflet loaded');
      setMapLoaded(true);
    };
    document.body.appendChild(script);

    // Load XLSX library
    const xlsxScript = document.createElement('script');
    xlsxScript.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    document.body.appendChild(xlsxScript);

    return () => {
      if (watchIdRef.current) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (locationUpdateIntervalRef.current) {
        clearInterval(locationUpdateIntervalRef.current);
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Initialize map when shown
  useEffect(() => {
    if (showMap && mapLoaded && !mapInstanceRef.current) {
      setTimeout(() => {
        initMap();
      }, 100);
    }
  }, [showMap, mapLoaded]);

  // Sync recording state
  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  // Handle location sharing - send to backend
  useEffect(() => {
    if (sharingLocation && position && myTrackId) {
      updateMyLocationToBackend();
      locationUpdateIntervalRef.current = setInterval(updateMyLocationToBackend, 5000);
    } else {
      if (locationUpdateIntervalRef.current) {
        clearInterval(locationUpdateIntervalRef.current);
        locationUpdateIntervalRef.current = null;
      }
    }
    return () => {
      if (locationUpdateIntervalRef.current) {
        clearInterval(locationUpdateIntervalRef.current);
      }
    };
  }, [sharingLocation, position, myTrackId]);

  // Handle friend tracking - subscribe to Socket.IO updates
  useEffect(() => {
    if (trackingMode && friendTrackId && socketRef.current) {
      console.log('👥 Subscribing to friend:', friendTrackId);
      
      // Subscribe to friend's location updates
      socketRef.current.emit('track:subscribe', friendTrackId);
      
      // Listen for real-time updates
      const handleLocationUpdate = (data) => {
        if (data.trackId === friendTrackId) {
          console.log('📍 Friend location updated:', data);
          updateFriendMarker(data);
        }
      };
      
      socketRef.current.on('location:updated', handleLocationUpdate);
      
      // Fetch initial location
      fetchFriendLocationFromBackend();
      
      return () => {
        console.log('👥 Unsubscribing from friend:', friendTrackId);
        socketRef.current.emit('track:unsubscribe', friendTrackId);
        socketRef.current.off('location:updated', handleLocationUpdate);
      };
    }
  }, [trackingMode, friendTrackId]);

  const updateMyLocationToBackend = async () => {
    if (!position || !myTrackId) return;
    
    try {
      // Send via Socket.IO for real-time updates
      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit('location:update', {
          trackId: myTrackId,
          lat: position.lat,
          lng: position.lng,
          speed: parseFloat(speed),
          accuracy: accuracy
        });
      }
      
      // Also send via REST API as backup
      await fetch(`${BACKEND_URL}/api/location/update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          trackId: myTrackId,
          lat: position.lat,
          lng: position.lng,
          speed: parseFloat(speed),
          accuracy: accuracy
        })
      });
      
      console.log('📤 Location updated to backend');
    } catch (error) {
      console.error('Error updating location to backend:', error);
    }
  };

  const fetchFriendLocationFromBackend = async () => {
    if (!friendTrackId) return;
    
    try {
      console.log('🔍 Fetching friend location:', friendTrackId);
      const response = await fetch(`${BACKEND_URL}/api/location/${friendTrackId}`);
      
      if (!response.ok) {
        console.log('Friend location not found');
        return;
      }
      
      const data = await response.json();
      console.log('📍 Friend location fetched:', data);
      
      if (!data.isRecent) {
        console.log('Friend location is outdated');
        return;
      }
      
      updateFriendMarker(data);
      
      // Fetch path history
      const pathResponse = await fetch(`${BACKEND_URL}/api/path/${friendTrackId}?hours=2`);
      const pathData = await pathResponse.json();
      
      if (pathData.points && pathData.points.length > 0) {
        console.log('📊 Friend path history:', pathData.points.length, 'points');
        updateFriendPath(pathData.points);
      }
    } catch (error) {
      console.error('Error fetching friend location:', error);
    }
  };

  const updateFriendMarker = (data) => {
    setFriendPosition(data);
    
    if (mapInstanceRef.current && window.L) {
      if (!friendMarkerRef.current) {
        const friendIcon = window.L.divIcon({
          html: '<div style="background: #22c55e; width: 20px; height: 20px; border-radius: 50%; border: 4px solid white; box-shadow: 0 4px 12px rgba(34, 197, 94, 0.8);"></div>',
          iconSize: [20, 20],
          className: ''
        });
        friendMarkerRef.current = window.L.marker([data.lat, data.lng], { icon: friendIcon }).addTo(mapInstanceRef.current);
        
        friendMarkerRef.current.bindPopup(`
          <div style="text-align: center;">
            <strong>Friend's Location</strong><br>
            Speed: ${data.speed} km/h<br>
            Accuracy: ${data.accuracy.toFixed(0)} m
          </div>
        `);
      } else {
        friendMarkerRef.current.setLatLng([data.lat, data.lng]);
        friendMarkerRef.current.getPopup().setContent(`
          <div style="text-align: center;">
            <strong>Friend's Location</strong><br>
            Speed: ${data.speed} km/h<br>
            Accuracy: ${data.accuracy.toFixed(0)} m
          </div>
        `);
      }
    }
  };

  const updateFriendPath = (points) => {
    if (!mapInstanceRef.current || !window.L) return;
    
    const pathCoords = points.map(point => [point.lat, point.lng]);
    
    if (pathCoords.length > 0) {
      if (friendPolylineRef.current) {
        friendPolylineRef.current.setLatLngs(pathCoords);
      } else {
        friendPolylineRef.current = window.L.polyline(pathCoords, {
          color: '#22c55e',
          weight: 5,
          opacity: 0.9,
          smoothFactor: 1
        }).addTo(mapInstanceRef.current);
      }
      
      // Fit map to show both users on first load
      if (position && !friendPolylineRef.current._wasInitialized) {
        const lastPoint = points[points.length - 1];
        const bounds = window.L.latLngBounds([
          [position.lat, position.lng],
          [lastPoint.lat, lastPoint.lng]
        ]);
        mapInstanceRef.current.fitBounds(bounds, { padding: [80, 80] });
        friendPolylineRef.current._wasInitialized = true;
      }
    }
  };

  const initMap = () => {
    if (mapInstanceRef.current || !window.L) return;

    try {
      const map = window.L.map('map').setView([20.5937, 78.9629], 5);
      
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(map);

      mapInstanceRef.current = map;

      const icon = window.L.divIcon({
        html: '<div style="background: #ff8c00; width: 20px; height: 20px; border-radius: 50%; border: 4px solid white; box-shadow: 0 4px 12px rgba(255, 140, 0, 0.8);"></div>',
        iconSize: [20, 20],
        className: ''
      });

      markerRef.current = window.L.marker([20.5937, 78.9629], { icon }).addTo(map);
      
      map.on('click', (e) => {
        if (optimizeMode) {
          handleMapClick(e.latlng);
        }
      });
      
      requestLocationPermission();
    } catch (error) {
      console.error('Error initializing map:', error);
    }
  };

  const requestLocationPermission = () => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const currentSpeed = pos.coords.speed ? (pos.coords.speed * 3.6).toFixed(2) : 0;
        const acc = pos.coords.accuracy;

        setPosition({ lat, lng });
        setSpeed(currentSpeed);
        setAccuracy(acc);
        setShowInfo(true);

        if (mapInstanceRef.current && markerRef.current) {
          mapInstanceRef.current.setView([lat, lng], 16);
          markerRef.current.setLatLng([lat, lng]);
        }

        startContinuousTracking();
      },
      (error) => {
        alert('Location permission denied or error occurred: ' + error.message);
        console.error('Geolocation error:', error);
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );
  };

  const startContinuousTracking = () => {
    if (watchIdRef.current) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    let lastUpdateTime = 0;
    let lastPosition = null;

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (position) => {
        const newLat = position.coords.latitude;
        const newLng = position.coords.longitude;
        const newSpeed = position.coords.speed ? (position.coords.speed * 3.6).toFixed(2) : 0;
        const acc = position.coords.accuracy;
        const currentTime = Date.now();

        const hasMovedEnough = !lastPosition || 
          calculateDistance(lastPosition.lat, lastPosition.lng, newLat, newLng) > 3;

        const isAccuracyGood = acc < 50;
        const isAccuracyAcceptable = acc < 150;

        if (!isAccuracyAcceptable) {
          return;
        }

        setPosition({ lat: newLat, lng: newLng });
        setSpeed(newSpeed);
        setAccuracy(acc);

        if (markerRef.current && mapInstanceRef.current) {
          markerRef.current.setLatLng([newLat, newLng]);
          if (!optimizeMode && !trackingMode) {
            mapInstanceRef.current.panTo([newLat, newLng]);
          }
        }

        if (recordingRef.current) {
          const shouldRecord = isAccuracyGood || 
                              (isAccuracyAcceptable && hasMovedEnough) ||
                              (currentTime - lastUpdateTime > 5000);

          if (shouldRecord) {
            lastUpdateTime = currentTime;
            lastPosition = { lat: newLat, lng: newLng };
            
            setPathData(prev => {
              const updated = [...prev, [newLat, newLng]];

              if (polylineRef.current && mapInstanceRef.current) {
                mapInstanceRef.current.removeLayer(polylineRef.current);
              }

              if (window.L && mapInstanceRef.current) {
                polylineRef.current = window.L.polyline(updated, {
                  color: '#ff8c00',
                  weight: 5,
                  opacity: 0.9,
                  smoothFactor: 1
                }).addTo(mapInstanceRef.current);
              }

              return updated;
            });

            const timestamp = new Date().toLocaleString('en-IN', {
              dateStyle: 'medium',
              timeStyle: 'medium'
            });
            
            getAddress(newLat, newLng).then(address => {
              setTrackingData(prev => [...prev, {
                timestamp,
                latitude: newLat.toFixed(6),
                longitude: newLng.toFixed(6),
                address,
                speed: newSpeed + ' km/h',
                accuracy: acc.toFixed(0) + ' m'
              }]);
            });
          }
        }
      },
      (error) => {
        console.error('Error tracking location:', error);
      },
      { 
        enableHighAccuracy: true,
        timeout: 5000,
        maximumAge: 0
      }
    );
  };

  const calculateDistance = (lat1, lng1, lat2, lng2) => {
    const R = 6371e3;
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lng2 - lng1) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  };

  const getAddress = async (lat, lng) => {
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
        {
          headers: {
            'User-Agent': 'LocationTrackerApp/1.0'
          }
        }
      );
      const data = await response.json();
      return data.display_name || 'Address not available';
    } catch (err) {
      console.error('Address fetch error:', err);
      return 'Unable to fetch address';
    }
  };

  const handleLiveLocation = () => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = pos.coords.accuracy;
        alert(`📍 Your Current Location:\n\nLatitude: ${lat.toFixed(6)}\nLongitude: ${lng.toFixed(6)}\nAccuracy: ${acc.toFixed(0)} meters`);
      },
      (error) => {
        alert('Unable to retrieve your location. Please allow location permission.\n\nError: ' + error.message);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleTrackInMap = () => {
    if (!mapLoaded) {
      alert('Map is still loading. Please wait a moment and try again.');
      return;
    }
    setOptimizeMode(false);
    setTrackingMode(false);
    setDestination(null);
    setRouteInfo(null);
    setShowMap(true);
  };

  const handleOptimizePath = () => {
    if (!mapLoaded) {
      alert('Map is still loading. Please wait a moment and try again.');
      return;
    }
    setOptimizeMode(true);
    setTrackingMode(false);
    setDestination(null);
    setRouteInfo(null);
    setShowMap(true);
  };

  const handleTrackFriend = () => {
    if (!mapLoaded) {
      alert('Map is still loading. Please wait a moment and try again.');
      return;
    }
    setShowEnterIdModal(true);
  };

  const startTrackingFriend = () => {
    if (!friendTrackId.trim()) {
      alert('Please enter a valid Track ID');
      return;
    }
    
    // Reset friend tracking state
    if (friendMarkerRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(friendMarkerRef.current);
      friendMarkerRef.current = null;
    }
    if (friendPolylineRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(friendPolylineRef.current);
      friendPolylineRef.current = null;
    }
    
    setFriendPosition(null);
    setTrackingMode(true);
    setOptimizeMode(false);
    setDestination(null);
    setRouteInfo(null);
    setShowEnterIdModal(false);
    setShowMap(true);
    
    // Enable location sharing if not already enabled
    if (!sharingLocation) {
      setSharingLocation(true);
    }
  };

  const copyTrackId = () => {
    navigator.clipboard.writeText(myTrackId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleLocationSharing = async () => {
    if (sharingLocation) {
      // Deactivate location sharing
      try {
        await fetch(`${BACKEND_URL}/api/location/deactivate/${myTrackId}`, {
          method: 'POST'
        });
        console.log('📍 Location sharing deactivated');
      } catch (error) {
        console.error('Error deactivating location:', error);
      }
    }
    setSharingLocation(!sharingLocation);
  };

  const handleMapClick = async (latlng) => {
    if (!position) {
      alert('⏳ Waiting for your location...\n\nPlease allow location access and wait a moment.');
      return;
    }

    if (destinationMarkerRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(destinationMarkerRef.current);
    }
    if (routeLineRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(routeLineRef.current);
    }

    setDestination({ lat: latlng.lat, lng: latlng.lng });

    const destIcon = window.L.divIcon({
      html: '<div class="destination-marker"></div>',
      iconSize: [30, 30],
      className: ''
    });

    destinationMarkerRef.current = window.L.marker([latlng.lat, latlng.lng], { 
      icon: destIcon 
    }).addTo(mapInstanceRef.current);

    setRouteInfo({ loading: true });

    try {
      const response = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${position.lng},${position.lat};${latlng.lng},${latlng.lat}?overview=full&geometries=geojson&steps=true`
      );
      const data = await response.json();

      if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const coordinates = route.geometry.coordinates.map(coord => [coord[1], coord[0]]);
        
        routeLineRef.current = window.L.polyline(coordinates, {
          color: '#22c55e',
          weight: 6,
          opacity: 0.9,
          smoothFactor: 1,
          className: 'route-line'
        }).addTo(mapInstanceRef.current);

        const bounds = window.L.latLngBounds([
          [position.lat, position.lng],
          [latlng.lat, latlng.lng]
        ]);
        mapInstanceRef.current.fitBounds(bounds, { padding: [80, 80] });

        const distance = (route.distance / 1000).toFixed(2);
        const duration = Math.round(route.duration / 60);
        
        const destAddress = await getAddress(latlng.lat, latlng.lng);
        
        setRouteInfo({
          distance,
          duration,
          address: destAddress,
          loading: false
        });
      } else {
        setRouteInfo({ 
          error: 'Could not find a route. Try placing the marker on or near a road.',
          loading: false 
        });
      }
    } catch (error) {
      console.error('Error fetching route:', error);
      setRouteInfo({ 
        error: 'Error calculating route. Please check your internet connection and try again.',
        loading: false 
      });
    }
  };

  const clearRoute = () => {
    if (destinationMarkerRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(destinationMarkerRef.current);
      destinationMarkerRef.current = null;
    }
    if (routeLineRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(routeLineRef.current);
      routeLineRef.current = null;
    }
    setDestination(null);
    setRouteInfo(null);
  };

  const handleBackToMenu = () => {
    setShowMap(false);
    setRecording(false);
    recordingRef.current = false;
    setShowInfo(false);
    setOptimizeMode(false);
    setTrackingMode(false);
    setDestination(null);
    setRouteInfo(null);
    setFriendPosition(null);
    
    if (destinationMarkerRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(destinationMarkerRef.current);
      destinationMarkerRef.current = null;
    }
    if (routeLineRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(routeLineRef.current);
      routeLineRef.current = null;
    }
    
    if (friendMarkerRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(friendMarkerRef.current);
      friendMarkerRef.current = null;
    }
    if (friendPolylineRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(friendPolylineRef.current);
      friendPolylineRef.current = null;
    }
    
    if (watchIdRef.current) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    
    if (polylineRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(polylineRef.current);
      polylineRef.current = null;
    }
    
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }
  };

  const toggleRecording = () => {
    if (!recording) {
      setRecording(true);
      recordingRef.current = true;
      setPathData([]);
      setTrackingData([]);
      
      if (position) {
        const initialPath = [[position.lat, position.lng]];
        setPathData(initialPath);
        
        const timestamp = new Date().toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'medium'
        });
        
        getAddress(position.lat, position.lng).then(address => {
          setTrackingData([{
            timestamp,
            latitude: position.lat.toFixed(6),
            longitude: position.lng.toFixed(6),
            address,
            speed: speed + ' km/h',
            accuracy: accuracy.toFixed(0) + ' m'
          }]);
        });
        
        if (window.L && mapInstanceRef.current) {
          if (polylineRef.current) {
            mapInstanceRef.current.removeLayer(polylineRef.current);
          }
          polylineRef.current = window.L.polyline(initialPath, {
            color: '#ff8c00',
            weight: 5,
            opacity: 0.9
          }).addTo(mapInstanceRef.current);
        }
      }
      
      alert('🔴 Recording started!\n\nYour path will be tracked in orange.\nMove around to see your path being recorded.');
    } else {
      setRecording(false);
      recordingRef.current = false;
      alert(`⏹ Recording stopped!\n\nTotal points recorded: ${pathData.length}\n\nGo back to menu and click "Export to Excel" to download your data.`);
    }
  };

  const exportToExcel = () => {
    if (trackingData.length === 0) {
      alert('❌ No tracking data available!\n\nPlease:\n1. Click "Track in Map"\n2. Click "Record Path"\n3. Move around to record your location\n4. Stop recording and come back to export');
      return;
    }

    if (!window.XLSX) {
      alert('Excel library is still loading. Please wait a moment and try again.');
      return;
    }

    try {
      const ws = window.XLSX.utils.json_to_sheet(trackingData);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'Location Data');
      
      const fileName = `location_tracking_${new Date().toISOString().split('T')[0]}_${Date.now()}.xlsx`;
      window.XLSX.writeFile(wb, fileName);
      
      alert(`✅ Excel file downloaded successfully!\n\nFile: ${fileName}\nTotal records: ${trackingData.length}\n\nData has been saved. You can now clear the data or record a new path.`);
    } catch (error) {
      alert('Error creating Excel file: ' + error.message);
    }
  };

  const clearAllData = () => {
    if (trackingData.length === 0) {
      alert('No data to clear!');
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to clear all recorded data?\n\nThis will delete ${trackingData.length} tracked points permanently.`
    );

    if (confirmed) {
      setPathData([]);
      setTrackingData([]);
      alert('✅ All tracking data has been cleared!');
    }
  };

  if (!showMap) {
    return (
      <div className="tracker-container">
        <div className="menu-container">
          <h1 className="menu-title">📍 Location Tracker</h1>
          
          <div className="track-id-section">
            <div className="track-id-header">
              <span className="track-id-label">Your Track ID:</span>
              <button 
                className={`share-toggle ${sharingLocation ? 'active' : ''}`}
                onClick={toggleLocationSharing}
              >
                {sharingLocation ? '🟢 Sharing' : '⚫ Share Location'}
              </button>
            </div>
            <div className="track-id-display">
              <span className="track-id-value">{myTrackId || 'Generating...'}</span>
              <button className="copy-btn" onClick={copyTrackId} disabled={!myTrackId}>
                {copied ? <Check size={18} /> : <Copy size={18} />}
              </button>
            </div>
            {sharingLocation && (
              <p className="share-note">✅ Your location is being shared. Friends can track you using this ID.</p>
            )}
            <div className={`connection-status ${socketConnected ? 'connected' : 'disconnected'}`}>
              <span className={`connection-dot ${socketConnected ? 'green' : 'red'}`}></span>
              {socketConnected ? 'Connected to server' : 'Disconnected from server'}
            </div>
          </div>
          
          <div className="option-card" onClick={handleLiveLocation}>
            <MapPin size={48} />
            <h2>Live Location</h2>
            <p>Get your current location coordinates instantly</p>
          </div>

          <div className="option-card" onClick={handleTrackInMap}>
            <Map size={48} />
            <h2>Track in Map</h2>
            <p>View and record your location path on an interactive map</p>
          </div>

          <div className="option-card track-friend-card" onClick={handleTrackFriend}>
            <Users size={48} />
            <h2>Track Friend</h2>
            <p>Enter a friend's Track ID to see their live location on the map</p>
          </div>

          <div className="option-card optimize-card" onClick={handleOptimizePath}>
            <Navigation size={48} />
            <h2>Optimize Path</h2>
            <p>Find the shortest route from your location to any destination</p>
          </div>

          <div className="option-card" onClick={exportToExcel}>
            <Download size={48} />
            <h2>Export to Excel</h2>
            <p>Download all recorded location data with speed and timestamps</p>
            {trackingData.length > 0 && (
              <div className="data-badge">
                {trackingData.length} points ready to export
              </div>
            )}
          </div>

          {trackingData.length > 0 && (
            <div className="option-card clear-data-card" onClick={clearAllData}>
              <Trash2 size={48} />
              <h2>Clear Data</h2>
              <p>Delete all recorded tracking data ({trackingData.length} points)</p>
            </div>
          )}
        </div>

        {showEnterIdModal && (
          <div className="modal-overlay" onClick={() => setShowEnterIdModal(false)}>
            <div className="modal-content" onClick={(e) => e.stopPropagation()}>
              <button className="modal-close" onClick={() => setShowEnterIdModal(false)}>
                <X size={24} />
              </button>
              <h2>Track Friend's Location</h2>
              <p>Enter your friend's Track ID to see their live location</p>
              <input
                type="text"
                className="track-id-input"
                placeholder="Enter Track ID (e.g., TRK-XXXXXXX)"
                value={friendTrackId}
                onChange={(e) => setFriendTrackId(e.target.value.toUpperCase())}
                onKeyPress={(e) => e.key === 'Enter' && startTrackingFriend()}
              />
              <button className="modal-btn" onClick={startTrackingFriend}>
                Start Tracking
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="map-view">
      <button className="back-btn" onClick={handleBackToMenu}>
        <ArrowLeft size={20} />
        <span>Back to Menu</span>
      </button>
      
      {trackingMode ? (
        <div className="tracking-friend-banner">
          <Users size={18} />
          <span>Tracking: {friendTrackId}</span>
          {friendPosition ? (
            <span style={{ color: '#22c55e', fontSize: '0.85rem', fontWeight: '600' }}>● Online</span>
          ) : (
            <span style={{ color: '#ef4444', fontSize: '0.85rem', fontWeight: '600' }}>● Searching...</span>
          )}
          <div className="tracking-legend">
            <span className="legend-item">
              <span className="legend-dot orange"></span> You
            </span>
            <span className="legend-item">
              <span className="legend-dot green"></span> Friend
            </span>
          </div>
        </div>
      ) : !optimizeMode ? (
        <button 
          className={`record-btn ${recording ? 'recording' : ''}`}
          onClick={toggleRecording}
        >
          {recording ? '⏹ Stop Recording' : '🔴 Record Path'}
        </button>
      ) : (
        <>
          <div className="optimize-instructions">
            <Navigation size={18} />
            <span>Click anywhere on the map to find the shortest route</span>
          </div>
          {destination && (
            <button className="clear-route-btn" onClick={clearRoute}>
              <X size={18} />
              <span>Clear Route</span>
            </button>
          )}
        </>
      )}
      
      <div id="map"></div>
      
      {!mapInstanceRef.current && (
        <div className="loading">
          <div className="loading-spinner"></div>
          <p>Loading map... Please wait</p>
        </div>
      )}
      
      {showInfo && position && (
        <div className="info-box">
          <div><span className="label">Latitude:</span> {position.lat.toFixed(6)}</div>
          <div><span className="label">Longitude:</span> {position.lng.toFixed(6)}</div>
          <div><span className="label">Speed:</span> {speed} km/h</div>
          <div>
            <span className="label">Accuracy:</span> 
            <span className={`accuracy-indicator ${
              accuracy < 20 ? 'excellent' : 
              accuracy < 50 ? 'good' : 
              accuracy < 100 ? 'fair' : 'poor'
            }`}>
              {accuracy.toFixed(0)} m
            </span>
          </div>
          {!optimizeMode && !trackingMode && <div><span className="label">Points Recorded:</span> {pathData.length}</div>}
          {recording && <div className="recording-indicator">🔴 RECORDING</div>}
          {trackingMode && friendPosition && (
            <>
              <div className="friend-divider">Friend's Location</div>
              <div><span className="label">Speed:</span> {friendPosition.speed} km/h</div>
              <div>
                <span className="label">Accuracy:</span> 
                <span className="accuracy-indicator good">
                  {friendPosition.accuracy.toFixed(0)} m
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {optimizeMode && routeInfo && (
        <div className="route-info-box">
          {routeInfo.loading ? (
            <div className="route-loading">
              <div className="route-loading-spinner"></div>
              <span>Calculating optimal route...</span>
            </div>
          ) : routeInfo.error ? (
            <div className="route-error">
              <span className="error-icon">⚠️</span>
              <span>{routeInfo.error}</span>
            </div>
          ) : (
            <>
              <div className="route-header">
                <Navigation size={20} />
                <span>Optimal Route Found</span>
              </div>
              <div className="route-detail">
                <span className="route-label">Distance:</span>
                <span className="route-value">{routeInfo.distance} km</span>
              </div>
              <div className="route-detail">
                <span className="route-label">Est. Time:</span>
                <span className="route-value">{routeInfo.duration} min</span>
              </div>
              <div className="route-destination">
                <span className="route-label">Destination:</span>
                <span className="route-address">{routeInfo.address}</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}