package org.ananthan.notes.auth

/** Test cipher: reversible but visibly not the plain text. */
class FakeCipher : Cipher {
    override fun encrypt(plain: ByteArray) = plain.map { (it.toInt() xor 0x5A).toByte() }.toByteArray().reversedArray()
    override fun decrypt(sealed: ByteArray) = sealed.reversedArray().map { (it.toInt() xor 0x5A).toByte() }.toByteArray()
}
