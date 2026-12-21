package com.wavedrop.app;

import android.nfc.cardemulation.HostApduService;
import android.os.Bundle;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Android NFC Host Card Emulation (HCE) responder for AirDrop-style "Bring Devices Together".
 * Responds to SELECT AID (F05741564544524F50 / "WAVEDROP") with this phone's live JSON beacon.
 * Works on Android 8–16 without deprecated Android Beam.
 */
public class WaveDropHceService extends HostApduService {

    public static final byte[] SELECT_APDU_HEADER = new byte[] {
        0x00, (byte) 0xA4, 0x04, 0x00, 0x09,
        (byte) 0xF0, 0x57, 0x41, 0x56, 0x45, 0x44, 0x52, 0x4F, 0x50
    };

    private static final byte[] SW_OK = new byte[] { (byte) 0x90, 0x00 };
    private static final byte[] SW_UNKNOWN = new byte[] { (byte) 0x6F, 0x00 };

    public static volatile String currentBeaconJson = "";
    public static volatile boolean tapAllowed = false;

    @Override
    public byte[] processCommandApdu(byte[] commandApdu, Bundle extras) {
        if (commandApdu == null || commandApdu.length < SELECT_APDU_HEADER.length) {
            return SW_UNKNOWN;
        }
        boolean matches = true;
        for (int i = 0; i < SELECT_APDU_HEADER.length; i++) {
            if (commandApdu[i] != SELECT_APDU_HEADER[i]) {
                matches = false;
                break;
            }
        }
        if (!matches) return SW_UNKNOWN;
        if (!tapAllowed || currentBeaconJson == null || currentBeaconJson.isEmpty()) {
            return SW_UNKNOWN;
        }

        byte[] payload = currentBeaconJson.getBytes(StandardCharsets.UTF_8);
        // Keep APDU response safely within 240 bytes for broad NFC controller compatibility
        if (payload.length > 240) {
            payload = Arrays.copyOf(payload, 240);
        }
        byte[] response = new byte[payload.length + 2];
        System.arraycopy(payload, 0, response, 0, payload.length);
        response[payload.length] = SW_OK[0];
        response[payload.length + 1] = SW_OK[1];
        return response;
    }

    @Override
    public void onDeactivated(int reason) {
        // Nothing to tear down
    }
}
