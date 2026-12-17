import { computed, reactive } from 'vue';
import { defineStore } from 'pinia';
import { useStorage } from '@vueuse/core';

import { useUmbrellaStore } from './umbrella.js';
import { useAuthStore } from './auth.js';

export const useSettingsStore = defineStore('settings', () => {
    const umbrellaStore = useUmbrellaStore();
    const authStore = useAuthStore();

    // Allowed range of PWM frequency in Hz (see globals.h)
    const pwmFreqMin = 5;
    const pwmFreqMax = 20000;

    // Allowed range of reverse delay in ms (see globals.h)
    const reverseDelayMin = 0;
    const reverseDelayMax = 30000;

    // Allowed rotation range in degrees, below 0° and above 360° is overlap (see globals.h)
    const minAngleMin = -180;
    const minAngleMax = 0;
    const maxAngleMin = 360;
    const maxAngleMax = 540;

    // Allowed elevation range in degrees (see globals.h)
    const elMinAngleMin = -90;
    const elMinAngleMax = 0;
    const elMaxAngleMin = 45;
    const elMaxAngleMax = 180;

    // Allowed ADS1115 inputs of the elevation voltage, A0 is azimuth (see globals.h)
    const elAdcChannels = [1, 2, 3];

    // Rotation range limits of an axis ('az' or 'el')
    function angleLimits(axis) {
        return axis === 'el'
            ? { minMin: elMinAngleMin, minMax: elMinAngleMax, maxMin: elMaxAngleMin, maxMax: elMaxAngleMax }
            : { minMin: minAngleMin, minMax: minAngleMax, maxMin: maxAngleMin, maxMax: maxAngleMax };
    }

    // Settings key of an axis: elevation keys have the prefix 'el', e.g. usePWM -> elUsePWM
    function axisKey(axis, key) {
        return axis === 'el' ? 'el' + key.charAt(0).toUpperCase() + key.slice(1) : key;
    }

    // Value of a setting of an axis
    function axisSetting(axis, key) {
        return settings[axisKey(axis, key)];
    }

    // Allowed I/O pins for each function, keep in sync with firmware (Pins.cpp)
    // ESP32-WROOM-32 (DevKit V4). Never used: 1, 3 (serial), 6 - 11 (flash),
    // 12 (flash voltage strapping), 36, 39 (spurious interrupts with WiFi).
    const rotPins = [16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33];
    const generalPins = [4, 5, 13, 14, 15, ...rotPins].sort((a, b) => a - b);
    // No pin, only allowed for the optional elevation speed output (PIN_NONE in globals.h)
    const pinNone = 255;
    const allowedPins = {
        ccw: rotPins,
        cw: rotPins,
        speed: [25, 26],
        sda: generalPins,
        scl: generalPins,
        led: [2, ...generalPins],
        button: [0, ...generalPins, 34, 35],
        elDown: rotPins,
        elUp: rotPins,
        elSpeed: [pinNone, 25, 26]
    };

    // Pins of the elevation rotor, only shown and sent while it is enabled
    const elPinNames = ['elDown', 'elUp', 'elSpeed'];

    // Notes shown next to pins with restrictions (i18n keys in settings.pins.notes)
    const pinNotes = {
        0: 'boot',
        2: 'strapping',
        5: 'strapping',
        15: 'strapping',
        34: 'inputOnly',
        35: 'inputOnly'
    };

    // Max allowed number of favorites
    const maxFavorites = 10;

    // **********************
    //    State, Reactives
    // **********************

    // Calibration parameters
    const calibration = reactive({
        u1: 0.0,
        u2: 0.0,
        a1: 0.0,
        a2: 0.0,
        offset: 0.0,
        inverted: false,  // Position voltage falls with increasing angle
        r1: 100000,  // Voltage divider, Rotor -- R1 -- ADC input
        r2: 35000    // Voltage divider, ADC input -- R2 -- GND
    });

    // Calibration of the optional elevation rotor, same keys
    const elCalibration = reactive({
        u1: 0.0,
        u2: 0.0,
        a1: 0.0,
        a2: 0.0,
        offset: 0.0,
        inverted: false,
        r1: 100000,
        r2: 35000
    });

    // Calibration of an axis ('az' or 'el')
    function calibrationOf(axis) {
        return axis === 'el' ? elCalibration : calibration;
    }

    // Factor from ADC input voltage to rotor voltage, (R1 + R2) / R2
    function dividerFactorOf(axis) {
        const cal = calibrationOf(axis);
        if (!(cal.r2 > 0)) {
            return 1.0;
        }
        return (cal.r1 + cal.r2) / cal.r2;
    }

    const dividerFactor = computed(() => dividerFactorOf('az'));

    // Favorites [{id, name, angle},...]
    const favorites = reactive({
        array: [],
        sortedBy: 'id'
    });

    // Rotor lock
    const lock = reactive({
        isLocked: false,
        by: '',
        name: useStorage('lock-name', '')
    });

    // New firmware file
    const firmware = reactive({
        file: null,
        name: '--',
        size: 0,    // Bytes
        md5: ''
    })

    // I/O pins, stored on the controller and applied after reboot
    const pins = reactive({
        ccw: null,
        cw: null,
        speed: null,
        sda: null,
        scl: null,
        led: null,
        button: null,
        elDown: null,
        elUp: null,
        elSpeed: null,
        rebootRequired: false
    });

    // Other settings
    const settings = reactive({
        espID: '--',
        version: '--',
        ssid: '--',
        rssi: '--',
        hasScreen: false,
        useScreen: false,
        adcOk: null,
        usePWM: false,
        pwmFreq: 1000,
        reverseDelay: 1000,
        minAngle: 0,
        maxAngle: 450,
        elEnabled: false,
        elAdcChannel: 1,
        elHasDAC: false,
        elUsePWM: false,
        elPwmFreq: 1000,
        elReverseDelay: 1000,
        elMinAngle: 0,
        elMaxAngle: 90,
        md5: '--',
        bootMinutes: '1786',
        hostname: '',
        firmwareUrl: '',
        mqttEnabled: false,
        mqttHost: '',
        mqttPort: 1883,
        mqttUser: '',
        mqttHasPassword: false,
        mqttTopic: '',
        mqttBaseTopic: '',
        mqttConnected: false,
        rotctldEnabled: false,
        rotctldPort: 4533,
        rotctldControl: true,
        rotctldParkAz: 0,
        rotctldParkEl: 0,
        rotctldClients: 0,
        rotctldListening: false
    });

    // Default URL of the list of available firmware versions
    const defaultFirmwareUrl = 'https://www.wraase.de/rotorcontrol/firmwares.json';

    // *************
    //    Getters
    // *************

    // Max number of favorites reached?
    const hasMaxFavorites = computed(() => {
        return favorites.array.length >= maxFavorites;
    });

    // Is rotor locked by someone else, or may this user not rotate?
    const isLockedByElse = computed(() => {
        if (!authStore.canRotate || (lock.isLocked && lock.name !== lock.by)) {
            return true;
        } else {
            return false;
        }
    });

    // Get calibration JSON message
    function getCalibrationMsg(a1_value, u1_value, a2_value, u2_value) {
        const cal = {
            a1: a1_value,
            a2: a2_value,
            u1: u1_value,
            u2: u2_value
        };
        return JSON.stringify(cal);
    }

    // Get voltage divider JSON message
    function getDividerMsg(r1_value, r2_value) {
        return JSON.stringify({ r1: r1_value, r2: r2_value });
    }

    // Get favorites JSON message, use unreffed copy sorted by ID
    const getFavoritesMsg = computed(() => {
        let copy = JSON.parse(JSON.stringify(favorites.array));
        copy.sort((a, b) => {
            return a.id - b.id;
        });
        return JSON.stringify(copy);
    });

    // Get lock JSON message
    const getLockMsg = computed(() => {
        return JSON.stringify(lock, ['isLocked', 'by']);
    });
    
    // Get screen JSON message
    const getScreenMsg = computed(() => {
        return JSON.stringify(settings, ['useScreen']);
    });

    // Get rotor settings JSON message
    const getRotorSettingsMsg = computed(() => {
        return JSON.stringify(settings, ['usePWM']);
    });

    // Get PWM frequency JSON message
    const getPWMFreqMsg = computed(() => {
        return JSON.stringify(settings, ['pwmFreq']);
    });

    // Get reverse delay JSON message
    const getReverseDelayMsg = computed(() => {
        return JSON.stringify(settings, ['reverseDelay']);
    });

    // Get rotation range JSON message
    const getRotationRangeMsg = computed(() => {
        return JSON.stringify(settings, ['minAngle', 'maxAngle']);
    });

    // Is min. rotation angle (in degrees) of an axis valid?
    function isValidMinAngle(angle, axis = 'az') {
        const l = angleLimits(axis);
        return Number.isInteger(angle) && angle >= l.minMin && angle <= l.minMax;
    }

    // Is max. rotation angle (in degrees) of an axis valid?
    function isValidMaxAngle(angle, axis = 'az') {
        const l = angleLimits(axis);
        return Number.isInteger(angle) && angle >= l.maxMin && angle <= l.maxMax;
    }

    // Is the elevation rotor in use?
    const hasElevation = computed(() => settings.elEnabled === true);

    // Is reverse delay (in ms) valid?
    function isValidReverseDelay(delay) {
        return Number.isInteger(delay) && delay >= reverseDelayMin && delay <= reverseDelayMax;
    }

    // Is PWM frequency valid?
    function isValidPWMFreq(freq) {
        return Number.isInteger(freq) && freq >= pwmFreqMin && freq <= pwmFreqMax;
    }

    // Pin functions in use: the elevation pins only while the elevation rotor is enabled
    const activePinNames = computed(() =>
        Object.keys(allowedPins).filter((name) => hasElevation.value || !elPinNames.includes(name))
    );

    // Is I/O pin allowed for given function and not used by any other function?
    function isValidPin(newPins, name) {
        const isDuplicate =
            newPins[name] !== pinNone &&
            activePinNames.value.some((other) => other !== name && newPins[other] === newPins[name]);
        return !isDuplicate && allowedPins[name].includes(newPins[name]);
    }

    // Get site of selected firmware in KBytes
    const getFirmwareKBytes = computed(() => {
        if (firmware.size == 0) {
            return 0;
        } else {
            return (firmware.size / 1024).toFixed(0);
        }
    })

    // Is firmware valid?
    const isFirmwareValid = computed(() => {
        if (
            firmware.name === '--' ||
            firmware.name.split('.').pop() !== 'bin' ||
            firmware.size === 0 ||
            firmware.size > 1638400 ||  // MAX_FIRMWARE_SIZE in Firmware.cpp
            firmware.md5 === '' ||
            firmware.md5.length !== 32
            ) {
            return false;
        }
        return true;
    });

    // Get human readable on-time string
    const getOnTimeHumanized = computed(() => {
        if (settings.bootMinutes === '--') {
            return null
        }
        const bootMinutes = Number(settings.bootMinutes)
        return {
            'days': Math.floor(bootMinutes / 1440),
            'hours': Math.floor((bootMinutes % 1440) / 60),
            'minutes': Math.floor(bootMinutes % 60)
        }  
    })

    // *************
    //    Actions
    // *************

    // Favorites
    // ---------

    // Test wether a given array is a valid array of favorites
    function isValidFavoritesArray(array) {
        // Check for array
        if (!Array.isArray(array)) {
            return false;
        }

        // Array is too long
        if (array.length > maxFavorites) {
            return false;
        }

        // Check for properties
        for (let item of array) {
            for (let prop of ['id', 'name', 'angle']) {
                if (!Object.hasOwn(item, prop)) {
                    return false;
                }
            }
        }

        return true;
    }

    // Add a new favorite if max number of favorites has not been reached
    function addFavorite(newName, newAngle, newElevation = null) {
        if (this.hasMaxFavorites) {
            return false;
        }
        const newFavorite = {
            id: favorites.array.length + 1,
            name: newName,
            angle: newAngle
        };
        // Elevation is optional, favorites without keep the current elevation
        if (newElevation !== null) {
            newFavorite.elevation = newElevation;
        }
        favorites.array.push(newFavorite);
        reapplyFavoriteSorting();
        umbrellaStore.sendFavorites();
        return true;
    }

    // Remove a favorite
    function remFavorite(index) {
        favorites.array.splice(index, 1); // 1. Remove Favorite
        reorderFavoritesIds(); // 2. Reorder IDs
        reapplyFavoriteSorting(); // 3. Reapply previous sorting
        umbrellaStore.sendFavorites(); // 4. Send changes to controller
    }

    // Remove all favorites
    function resetFavorites() {
        favorites.array = [];
        umbrellaStore.sendFavorites();
    }

    // Reset IDs to fill the gap that a removed favorite left behind
    // Works on copy of favorites first and replaces original array with result
    function reorderFavoritesIds() {
        let copy = JSON.parse(JSON.stringify(favorites.array));
        copy.sort((a, b) => {
            return a.id - b.id;
        });
        for (let i = 0; i < copy.length; i++) {
            copy[i].id = i + 1;
        }
        favorites.array = copy;
    }

    // Move a favorite one place up (-1) or down (+1) in the custom order (= its ID).
    // Swaps the IDs with the neighbour, switches the list to the custom order
    // and sends the new order to the controller.
    function moveFavorite(id, direction) {
        let copy = JSON.parse(JSON.stringify(favorites.array));
        copy.sort((a, b) => {
            return a.id - b.id;
        });
        const from = copy.findIndex((fav) => fav.id === id);
        const to = from + direction;
        if (from < 0 || to < 0 || to >= copy.length) {
            return false;
        }
        const moved = copy.splice(from, 1)[0];
        copy.splice(to, 0, moved);
        for (let i = 0; i < copy.length; i++) {
            copy[i].id = i + 1;
        }
        favorites.array = copy;
        sortFavoritesBy.id();
        umbrellaStore.sendFavorites();
        return true;
    }

    // Collection of favorites sorting functions
    const sortFavoritesBy = {
        id: function (save = true) {
            favorites.array.sort((a, b) => {
                return a.id - b.id;
            });
            favorites.sortedBy = save ? 'id' : favorites.sortedBy;
        },

        name: function (save = true) {
            favorites.array.sort((a, b) => {
                const nameA = a.name.toUpperCase();
                const nameB = b.name.toUpperCase();
                if (nameA < nameB) {
                    return -1;
                }
                if (nameA > nameB) {
                    return 1;
                }
                return 0;
            });
            favorites.sortedBy = save ? 'name' : favorites.sortedBy;
        },

        angle: function (save = true) {
            favorites.array.sort((a, b) => {
                return a.angle - b.angle;
            });
            favorites.sortedBy = save ? 'angle' : favorites.sortedBy;
        }
    };

    // Reapply previous favorites sorting
    function reapplyFavoriteSorting() {
        sortFavoritesBy[favorites.sortedBy](false);
    }

    // Lock
    // ----

    // Close lock
    function closeLock() {
        lock.by = lock.name;
        lock.isLocked = true;
        umbrellaStore.sendLock();
    }

    // Open lock
    function openLock() {
        lock.isLocked = false;
        lock.by = '';
        umbrellaStore.sendLock();
    }

    // Reset lock
    function resetLock() {
        lock.by = '';
        lock.isLocked = false;
        lock.name = '';
        umbrellaStore.sendLock();
    }

    // Screen
    // ------

    // Toggle on/off hardware screen
    function toggleScreen() {
        if (settings.hasScreen) {
            settings.useScreen = !settings.useScreen;
            umbrellaStore.sendScreen();
        } else {
            settings.useScreen = false;
        }
    }

    // Rotor settings
    // --------------

    // Set rotor settings of an axis ('az' or 'el'), e.g. { usePWM: true }.
    // Elevation keys get the prefix 'el'.
    function setAxisSettings(axis, values) {
        const msg = {};
        for (const key in values) {
            settings[axisKey(axis, key)] = values[key];
            msg[axisKey(axis, key)] = values[key];
        }
        umbrellaStore.sendConfig(msg);
    }

    // Toggle on/off speed control via PWM
    function togglePWM(axis = 'az') {
        if (!isLockedByElse.value) {
            setAxisSettings(axis, { usePWM: !axisSetting(axis, 'usePWM') });
        }
    }

    // Set PWM frequency
    function setPWMFreq(freq, axis = 'az') {
        if (!isLockedByElse.value && isValidPWMFreq(freq)) {
            setAxisSettings(axis, { pwmFreq: freq });
        }
    }

    // Set reverse delay in ms
    function setReverseDelay(delay, axis = 'az') {
        if (!isLockedByElse.value && isValidReverseDelay(delay)) {
            setAxisSettings(axis, { reverseDelay: delay });
        }
    }

    // Set rotation range in degrees
    function setRotationRange(min, max, axis = 'az') {
        if (!isLockedByElse.value && isValidMinAngle(min, axis) && isValidMaxAngle(max, axis) && min < max) {
            setAxisSettings(axis, { minAngle: min, maxAngle: max });
        }
    }

    // Enable / disable the elevation rotor
    function setElevationEnabled(enable) {
        if (!isLockedByElse.value) {
            settings.elEnabled = enable;
            umbrellaStore.sendConfig({ elEnabled: enable });
        }
    }

    // Set ADS1115 input of the elevation voltage
    function setElAdcChannel(channel) {
        if (!isLockedByElse.value && elAdcChannels.includes(channel)) {
            settings.elAdcChannel = channel;
            umbrellaStore.sendConfig({ elAdcChannel: channel });
        }
    }

    // Set I/O pins, state is updated when controller responds.
    // Elevation pins are left out while the elevation rotor is disabled.
    function setPins(newPins) {
        const names = activePinNames.value;
        if (!isLockedByElse.value && names.every((name) => isValidPin(newPins, name))) {
            umbrellaStore.sendPins(JSON.stringify(newPins, names));
        }
    }

    // Reset I/O pins to defaults
    function resetPins() {
        if (!isLockedByElse.value) {
            umbrellaStore.sendPins(JSON.stringify({ reset: true }));
        }
    }

    // *************
    return {
        allowedPins,
        pinNone,
        elPinNames,
        activePinNames,
        pinNotes,
        elMinAngleMin,
        elMinAngleMax,
        elMaxAngleMin,
        elMaxAngleMax,
        elAdcChannels,
        angleLimits,
        axisKey,
        axisSetting,
        hasElevation,
        setElevationEnabled,
        setElAdcChannel,
        elCalibration,
        calibrationOf,
        dividerFactorOf,
        pins,
        isValidPin,
        setPins,
        resetPins,
        pwmFreqMin,
        pwmFreqMax,
        reverseDelayMin,
        reverseDelayMax,
        getReverseDelayMsg,
        isValidReverseDelay,
        setReverseDelay,
        minAngleMin,
        minAngleMax,
        maxAngleMin,
        maxAngleMax,
        getRotationRangeMsg,
        isValidMinAngle,
        isValidMaxAngle,
        setRotationRange,
        calibration,
        defaultFirmwareUrl,
        dividerFactor,
        getDividerMsg,
        favorites,
        settings,
        lock,
        firmware,
        hasMaxFavorites,
        isLockedByElse,
        getCalibrationMsg,
        getFavoritesMsg,
        getLockMsg,
        getScreenMsg,
        getRotorSettingsMsg,
        getPWMFreqMsg,
        isValidPWMFreq,
        getFirmwareKBytes,
        getOnTimeHumanized,
        isFirmwareValid,
        isValidFavoritesArray,
        addFavorite,
        remFavorite,
        moveFavorite,
        resetFavorites,
        sortFavoritesBy,
        reapplyFavoriteSorting,
        closeLock,
        openLock,
        resetLock,
        toggleScreen,
        togglePWM,
        setPWMFreq
    };
});
